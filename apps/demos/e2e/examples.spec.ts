import {readFile} from "node:fs/promises";

import {type Page, expect, test} from "@playwright/test";
import {strFromU8, unzipSync} from "fflate";

test.use({
	launchOptions: {
		ignoreDefaultArgs: ["--hide-scrollbars"],
		args: ["--disable-features=OverlayScrollbar"],
	},
});

test.beforeEach(async ({page}) => {
	// Keep the tests independent of public tile services.
	await page.route(
		/\/tiles\/osm\/|https:\/\/tile\.openstreetmap\.org\//,
		(route) => route.fulfill({status: 204}),
	);
});

async function download(page: Page, name: string) {
	const pending = page.waitForEvent("download");
	await page.getByRole("button", {name, exact: true}).click();
	const file = await pending;
	return readFile(await file.path());
}

test("all 120 examples have unique routes and filters survive a round trip", async ({
	page,
}) => {
	await page.goto("/examples");
	const cards = page.locator("a.ex-card");
	await expect(cards).toHaveCount(120);
	const paths = await cards.evaluateAll((links) =>
		links.map((link) => link.getAttribute("href")),
	);
	expect(
		paths
			.map((path) => Number(path?.split("/").at(-1)?.split("-")[0]))
			.sort((a, b) => a - b),
	).toEqual(Array.from({length: 120}, (_, i) => i + 1));
	const topics = page.locator(".ex-topics button span");
	expect(await topics.allTextContents()).toEqual([
		"120",
		...Array<string>(10).fill("12"),
	]);
	await expect(cards.first().getByRole("heading")).toHaveText(
		"Build a custom sidebar and zoom controls",
	);
	await expect(cards.first()).toContainText("Open studios in Braunschweig");
	await page.getByRole("button", {name: "List", exact: true}).click();
	await expect(
		page.locator(".ex-list .ex-card").first().getByRole("heading"),
	).toHaveText("Build a custom sidebar and zoom controls");
	await page.getByRole("searchbox").pressSequentially("#71");
	await expect(cards).toHaveCount(1);
	await cards.click();
	await expect(page.locator(".ex-demo-stage .ol-viewport")).toBeVisible();
	const desktop = page.locator(".ex-demo-stage .ms3-wrapper--desktop");
	await expect(desktop).toBeVisible();
	await page.getByRole("link", {name: "Code", exact: true}).click();
	await expect(page.locator(".ex-code-scroll code")).toBeVisible();
	await page.getByRole("link", {name: "Live demo", exact: true}).click();
	await expect(desktop).toBeVisible();
	await page.getByRole("link", {name: "Back to results"}).click();
	await expect(page.getByRole("searchbox")).toHaveValue("#71");
	await expect(cards).toHaveCount(1);
});

test("source, ZIP and adjacent examples stay in sync", async ({page}) => {
	await page.goto("/examples/71?tab=code");
	const source = page.locator(".ex-code-scroll code");
	await expect(source).toContainText("PointInputControls");
	await page.getByRole("button", {name: "PointInputControls"}).click();
	await expect(source.locator("mark")).toHaveText("PointInputControls");
	const tsx = await download(page, "Download .tsx");
	expect(tsx.toString()).toBe(await source.textContent());

	await page.getByRole("link", {name: "Run locally", exact: true}).click();
	await expect(
		page.getByRole("heading", {name: "Run the Vite project"}),
	).toBeVisible();
	const files = unzipSync(await download(page, "Download project"));
	const root = "mapsight-71-civic-311-defect-reporter/";
	const dir = root + "src/";
	expect(strFromU8(files[dir + "Example.tsx"]!)).toBe(tsx.toString());
	expect(strFromU8(files[dir + "editor.ts"]!)).toContain("EditorMixin");
	expect(
		strFromU8(files[root + "src/vector-styles/examples/_common.scss"]!),
	).toContain("#pointInput");
	expect(strFromU8(files[root + "package.json"]!)).toContain("@mapsight/ui");

	await page.getByRole("link", {name: "Next"}).click();
	await expect(source).toContainText("mapsight-72-");
	await page.getByRole("link", {name: "Code", exact: true}).click();
	await expect(source).toContainText("PointInputControls");
	expect((await download(page, "Download .tsx")).toString()).not.toBe(
		tsx.toString(),
	);
});

test("drawing a new sighting after Undo starts a fresh edit", async ({
	page,
}) => {
	await page.goto("/examples/76");
	const map = page.locator(".ex-demo-stage .ol-viewport");
	const count = page.locator(".ex-demo-stage output");
	const undo = page.getByRole("button", {name: "Undo", exact: true});
	const redo = page.getByRole("button", {name: "Redo", exact: true});
	await expect(count).toHaveText("1 sighting");
	await map.click({position: {x: 150, y: 180}});
	await expect(count).toHaveText("2 sightings");
	await undo.click();
	await expect(redo).toBeEnabled();
	await map.click({position: {x: 260, y: 210}});
	await expect(count).toHaveText("2 sightings");
	await expect(redo).toBeDisabled();
	await undo.click();
	await redo.click();
	await expect(count).toHaveText("2 sightings");
	await expect(redo).toBeDisabled();
});

test("the vector style shown in Code is the style used by the exported map", async ({
	page,
}) => {
	await page.goto("/examples/31?tab=code");
	await page.getByRole("button", {name: /_campus\.scss$/}).click();
	const source = page.locator(".ex-code-scroll code");
	await expect(source).toContainText("extrusionRoof");
	const files = unzipSync(await download(page, "Download project"));
	const dir = "mapsight-31-courtyard-3d-campus/src/vector-styles/";
	expect(strFromU8(files[dir + "examples.scss"]!)).toBe(
		'@use "examples/campus";\n',
	);
	expect(strFromU8(files[dir + "examples/_campus.scss"]!)).toBe(
		await source.textContent(),
	);
});

test("the sharing frame exports a 1200 by 630 PNG", async ({page}) => {
	await page.goto("/examples/21/og");
	await expect(page.locator("[data-og-frame]")).toHaveAttribute(
		"viewBox",
		"0 0 1200 630",
	);
	const png = await download(page, "Download PNG");
	expect(png.toString("ascii", 1, 4)).toBe("PNG");
	expect(png.readUInt32BE(16)).toBe(1200);
	expect(png.readUInt32BE(20)).toBe(630);
});

test("code distinguishes Mapsight actions, selectors and components from syntax", async ({
	page,
}) => {
	await page.goto("/examples/76?tab=code");
	const source = page.locator(".ex-code-scroll code");
	await expect(source.locator('[data-syntax="keyword"]').first()).toHaveText(
		"import",
	);
	await expect(source.locator('[data-api="action"]')).toHaveText([
		"undo",
		"redo",
	]);
	await expect(source.locator('[data-api="selector"]')).toHaveText([
		"canUndo",
		"canRedo",
	]);
	await expect(source.locator('[data-api="component"]').first()).toHaveText(
		"Instance",
	);
	const original = await source.textContent();
	await page.getByRole("button", {name: "canRedo", exact: true}).click();
	await expect(source.locator("mark")).toHaveText("canRedo");
	expect(await source.textContent()).toEqual(original);
});

test.describe("classic scrollbars", () => {
	test("a station picker fits a narrow wizard", async ({page}) => {
		await page.setViewportSize({width: 375, height: 812});
		await page.goto("/examples/59");
		const stage = page.locator(".ex-demo-stage");
		await expect(stage.getByRole("combobox").first()).toBeVisible();
		expect(
			await stage.evaluate((el) => el.scrollWidth - el.clientWidth),
		).toBe(0);
	});

	test("the map and list share the page scroll when details change size", async ({
		page,
	}) => {
		await page.setViewportSize({width: 1280, height: 800});
		await page.goto("/examples/1");
		await page.getByRole("button", {name: "Burgplatz fountain"}).click();
		const info = page.locator(".ms3-feature-selection-info__wrapper");
		await expect(info).toBeVisible();
		await expect(info).toHaveCSS("overflow-y", "auto");
		await page
			.getByRole("button", {name: "close information dialog"})
			.click();
		await page.goto("/examples/11");
		const stage = page.locator(".ex-demo-stage");
		await expect(stage.locator(".ol-viewport")).toBeVisible();
		await expect(stage).toHaveCSS("overflow-y", "visible");
		expect(
			await stage.evaluate((el) => el.scrollHeight - el.clientHeight),
		).toBeLessThanOrEqual(1);
	});

	async function expectNoScrollbarDuringSelection(page: Page, name: string) {
		const frames = await page
			.getByRole("button", {name, exact: true})
			.evaluate(
				(el) =>
					new Promise<number[]>((resolve) => {
						const widths: number[] = [];
						const start = performance.now();
						(el as HTMLButtonElement).click();
						function sample() {
							const panel = document.querySelector<HTMLElement>(
								".ms3-feature-selection-info__wrapper",
							);
							if (panel)
								widths.push(
									panel.offsetWidth - panel.clientWidth,
								);
							if (performance.now() - start < 450)
								requestAnimationFrame(sample);
							else resolve(widths);
						}
						requestAnimationFrame(sample);
					}),
			);
		expect(frames.length).toBeGreaterThan(0);
		expect(Math.max(...frames)).toBe(0);
	}

	test("stacked feature details keep their width while opening", async ({
		page,
	}) => {
		await page.setViewportSize({width: 390, height: 844});
		await page.goto("/examples/68");
		await expectNoScrollbarDuringSelection(page, "Ink & Ivy");
	});

	test("opening the market sheet does not flash a scrollbar", async ({
		page,
	}) => {
		await page.setViewportSize({width: 390, height: 844});
		await page.goto("/examples/61");
		for (const reducedMotion of ["no-preference", "reduce"] as const) {
			await page.emulateMedia({reducedMotion});
			await page
				.getByRole("button", {name: "close information dialog"})
				.click();
			await expectNoScrollbarDuringSelection(page, "Churros");
		}
		await page.setViewportSize({width: 320, height: 568});
		const panel = page.locator(
			".ms3-feature-selection-sheet .ms3-feature-selection-info__wrapper",
		);
		await expect(panel).toHaveCSS("overflow-y", "auto");
		await expect
			.poll(() =>
				panel.evaluate((el) => el.scrollHeight - el.clientHeight),
			)
			.toBeGreaterThan(0);
	});
});

test("browsing by component keeps the selection and stays in the filtered results", async ({
	page,
}) => {
	await page.goto("/examples");
	await page.getByRole("button", {name: "Map controls", exact: true}).click();
	const cards = page.locator("a.ex-card");
	await expect(
		page.getByRole("button", {name: "Map controls", exact: true}),
	).toHaveAttribute("aria-pressed", "true");
	await expect(cards.first()).toHaveAttribute("href", /\/81-/);
	const next = await cards.nth(1).getAttribute("href");
	await cards.first().click();
	await expect(
		page.getByRole("navigation", {name: "Example views"}).getByRole("link"),
	).toHaveText(["Live demo", "Code", "Run locally"]);
	const studio = page.getByRole("button", {name: /Studio Echo/});
	await studio.click();
	await expect(studio).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".ms3-attribution a")).toHaveAttribute(
		"href",
		/openstreetmap.org\/copyright/,
	);
	await page.getByRole("link", {name: "Code", exact: true}).click();
	const code = page.locator(".ex-code-scroll code");
	await expect(code).toContainText("useFeatureSelection");
	await expect(code.locator('[data-api="action"]').first()).toHaveText(
		"animate",
	);
	await page.getByRole("link", {name: "Live demo"}).click();
	await expect(studio).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("link", {name: "Next"}).click();
	await expect(page).toHaveURL(new URL(next!, page.url()).href);
	await page.getByRole("link", {name: "Back to results"}).click();
	await expect(
		page.getByRole("button", {name: "Map controls", exact: true}),
	).toHaveAttribute("aria-pressed", "true");
	await expect(cards.nth(1)).toBeFocused();
});

test("a mobile list keeps desk details readable and the booking action updates only that desk", async ({
	page,
}) => {
	await page.setViewportSize({width: 375, height: 812});
	await page.goto("/examples/82");
	const desks = page.locator(".ms3-list__item__head");
	const atrium = desks.filter({hasText: "Atrium quiet pod"});
	const title = await atrium.locator(".ms3-list__main").boundingBox();
	const info = await atrium.locator(".ms3-list__info").boundingBox();
	expect(info!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
	await expect(page.locator(".ms3-list-header")).toBeHidden();
	await expect(page.locator(".ms3-viewport-button")).toHaveCount(0);
	await atrium.click();
	const reserve = page.getByRole("button", {name: "Reserve desk"});
	const cancel = page.getByRole("button", {name: "Cancel reservation"});
	await reserve.click();
	await expect(cancel).toBeVisible();
	await desks.filter({hasText: "Oker standing desk"}).click();
	await expect(reserve).toBeVisible();
	await atrium.click();
	await cancel.click();
	await expect(reserve).toBeVisible();
});

test("scoped themes switch without remounting the selected place", async ({
	page,
}) => {
	await page.goto("/examples/86");
	const node = page.getByRole("button", {name: /East relay/}).first();
	await node.click();
	const panel = page.locator(".ms3-feature-selection-info__wrapper");
	await expect(panel).toBeVisible();
	const list = page.locator(".ms3-list__item").first();
	await expect(list).toHaveCSS("background-color", "rgb(18, 38, 56)");
	await page.getByRole("button", {name: /Night mode/}).click();
	await expect(list).toHaveCSS("background-color", "rgb(255, 255, 255)");
	await expect(panel).toBeVisible();
});

test("standalone downloads contain the hooks and theme used by a custom interface", async ({
	page,
}) => {
	await page.goto("/examples");
	await page.locator(".ex-quick-code").first().click();
	await expect(page).toHaveURL(/\/81-[^?]+\?tab=code$/);
	await expect(page.locator(".ex-demo-stage")).toHaveCount(0);
	const source = page.locator(".ex-code-scroll code");
	await expect(source).toContainText("MapFrame");
	const zip = unzipSync(await download(page, "Download project"));
	const src = "mapsight-81-headless-tailwind-showroom/src/";
	const text = (path: string) => strFromU8(zip[src + path]!);
	expect(text("Example.tsx")).toBe(await source.textContent());
	expect(text("ui/components/map-frame.tsx")).toContain(
		"@mapsight/ui/components/map",
	);
	expect(text("ui/hooks/useMapActions.ts")).toContain("setLayerOption");
	expect(text("ui/plugins/map-defaults.ts")).toContain("createMapPlugins");
	expect(text("studios.ts")).toContain("Studio Echo");
	expect(text("themes/_day-night.scss")).toContain("data-ms-theme");
});

test("the station example retains the worker URL in its Vite project", async ({
	page,
}) => {
	await page.goto("/examples/51?tab=setup");
	const files = unzipSync(await download(page, "Download project"));
	const register = Object.keys(files).find((key) =>
		key.endsWith("/register-static-mock.ts"),
	);
	expect(strFromU8(files[register!]!)).toContain(
		"../mock-service-worker.ts?worker&url",
	);
});

for (const [name, width] of [
	["phone", 390],
	["desktop", 1280],
] as const) {
	test(`a shared link opens the list with the same filters (${name})`, async ({
		page,
	}) => {
		// Always use the dialog, not the share menu of the system.
		await page.addInitScript({
			content: "delete Navigator.prototype.share;",
		});
		await page.setViewportSize({width, height: 900});
		await page.goto("/examples/67");
		const items = page.locator(".ms3-list__item");
		const heron = page.getByRole("button", {name: /^Heron/});
		const search = page.getByLabel("search in list");
		await expect(items).toHaveCount(6);
		await heron.click();
		await page.getByRole("button", {name: "search in list"}).click();
		await search.fill("pond");
		await expect(items).toHaveText([/Reed pond/]);
		await expect(page).toHaveURL(/&tags=Species:Heron&search=pond$/);

		await page.getByRole("button", {name: "Share this view"}).click();
		const dialog = page.getByRole("dialog", {name: "Share link"});
		await expect(dialog.getByRole("link")).toHaveText(page.url());
		// The dialog sits in the map overlay, which lets clicks through.
		await dialog.getByRole("button", {name: "Close share dialog"}).click();
		await expect(dialog).toBeHidden();

		await page.reload();
		await expect(items).toHaveText([/Reed pond/]);
		await expect(heron).toHaveAttribute("aria-pressed", "true");
		await expect(search).toHaveValue("pond");
		await page.getByRole("button", {name: "Reset filters"}).click();
		await expect(items).toHaveCount(6);
		await expect(page).not.toHaveURL(/tags|search/);

		await page.getByRole("link", {name: "Herons"}).click();
		await expect(items).toHaveCount(3);
		await page.goBack();
		await expect(items).toHaveCount(6);
	});
}
