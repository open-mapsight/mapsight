import {type BrowserContext, type Page, expect, test} from "@playwright/test";

/**
 * "Explore by direction" on the offline six-stop demo. Every request that
 * leaves loopback is aborted and fails the test, so tiles, fonts and CDNs
 * cannot sneak in.
 */

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function isLoopback(url: string) {
	const {protocol, hostname} = new URL(url);
	if (protocol === "data:" || protocol === "blob:") return true;
	return LOOPBACK_HOSTS.has(hostname);
}

async function blockExternalRequests(context: BrowserContext) {
	const external: string[] = [];
	await context.route("**/*", async (route) => {
		const url = route.request().url();
		if (isLoopback(url)) {
			await route.continue();
			return;
		}
		external.push(url);
		await route.abort("blockedbyclient");
	});
	context.on("page", (page) =>
		page.on("websocket", (socket) => {
			if (!isLoopback(socket.url())) external.push(socket.url());
		}),
	);
	return external;
}

// Pinned here so the spec behaves the same under the default demos config:
// all six stops on screen, English UI, no service worker hiding requests.
test.use({
	viewport: {width: 1280, height: 1000},
	locale: "en-US",
	serviceWorkers: "block",
});

let external: string[] = [];

test.beforeEach(async ({context}) => {
	// Playwright blocks registration but still exposes serviceWorker. Model a
	// browser without it so the static demo never waits for a blocked worker.
	await context.addInitScript(() => {
		// eslint-disable-next-line n/no-unsupported-features/node-builtins -- This script runs in the browser.
		Reflect.deleteProperty(Navigator.prototype, "serviceWorker");
	});
	external = await blockExternalRequests(context);
});

test.afterEach(() => {
	expect(external, "requests outside loopback").toEqual([]);
});

async function openDemo(page: Page) {
	await page.goto("/ui/spatial-navigation");
	const explorer = page.getByRole("group", {name: "Explore by direction"});
	// The first dev-server visit may reload once after optimizing dependencies.
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-visible",
		"6",
		{
			timeout: 30_000,
		},
	);
	await page.waitForLoadState("networkidle");
	await expect(explorer).toHaveAttribute("data-ms3-spatial-nav-visible", "6");
	return {
		explorer,
		main: explorer.locator(".ms3-spatial-nav__current"),
		live: explorer.getByRole("status"),
	};
}

test("moves by direction, opens details, filters, stacks and rotates", async ({
	page,
}) => {
	const {explorer, main, live} = await openDemo(page);
	await expect(live).toHaveAttribute("aria-live", "polite");
	await expect(main).toHaveText(
		"Start at the stop nearest to the map centre",
	);

	// Start at the stop under the map centre, then move east by keyboard.
	await main.focus();
	await page.keyboard.press("Home");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-central",
	);
	await expect(live).toHaveText(
		"Central Plaza: nearest visible stop, at the map centre. 6 visible stops.",
	);

	await page.keyboard.press("ArrowRight");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-east-gate",
	);
	await expect(live).toHaveText(
		/^East Gate: \d+ m east of Central Plaza\. 6 visible stops\.$/,
	);
	await expect(main).toHaveText("Current stop: East Gate");
	await expect(main).toBeFocused();

	// Enter opens the standard details; Escape closes them and returns focus.
	await page.keyboard.press("Enter");
	const details = page.getByRole("region", {name: "East Gate"});
	await expect(details).toBeVisible();
	await expect
		.poll(() =>
			details.evaluate((region) =>
				region.contains(document.activeElement),
			),
		)
		.toBe(true);
	await page.keyboard.press("Escape");
	await expect(details).toHaveCount(0);
	await expect(main).toBeFocused();
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-east-gate",
	);

	// Nothing lies east of the easternmost stop.
	await page.keyboard.press("ArrowRight");
	await expect(live).toHaveText(
		"No visible stop east of East Gate. Try another direction.",
	);
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-east-gate",
	);

	// The category filter hides the current (tram) stop.
	// The tag entries name their state too, e.g. "Bus, inactive".
	const busFilter = page.getByRole("checkbox", {name: /^Bus\b/});
	await busFilter.click();
	await expect(explorer).toHaveAttribute("data-ms3-spatial-nav-visible", "4");
	await expect(main).toHaveText(
		"East Gate is hidden. Moves continue from its last position.",
	);
	await main.focus();
	await page.keyboard.press("ArrowLeft");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-central",
	);
	await expect(live).toHaveText(
		/^Central Plaza: \d+ m west of the last position of East Gate\. 4 visible stops\.$/,
	);
	await expect(main).toBeFocused();

	await busFilter.click();
	await expect(explorer).toHaveAttribute("data-ms3-spatial-nav-visible", "6");

	// Two platforms share one coordinate: land on the first, step to the next.
	await main.focus();
	await page.keyboard.press("ArrowLeft");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-market-a",
	);
	await expect(live).toHaveText(
		/^Market Square A: \d+ m west of Central Plaza\. 6 visible stops\. 1 of 2 at this location, Page Down for the next\.$/,
	);
	await page.keyboard.press("PageDown");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-market-b",
	);
	await expect(live).toHaveText("Market Square B. 2 of 2 at this location.");

	// Rotate a quarter turn clockwise: north now points right on screen.
	await page.getByRole("button", {name: "Rotate map 90° clockwise"}).click();
	await expect(
		explorer.getByRole("button", {name: "Move right (towards north)"}),
	).toBeVisible();
	await main.focus();
	await page.keyboard.press("ArrowDown");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-central",
	);
	await expect(live).toHaveText(
		/^Central Plaza: \d+ m east \(down on screen\) of Market Square B\. 6 visible stops\.$/,
	);
	await page.keyboard.press("ArrowRight");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-north-hill",
	);
	await expect(live).toHaveText(
		/^North Hill: \d+ m north \(right on screen\) of Central Plaza\. 6 visible stops\.$/,
	);
	await page.keyboard.press("ArrowRight");
	await expect(live).toHaveText(
		"No visible stop north (right on screen) of North Hill. Try another direction.",
	);
	await expect(main).toBeFocused();
});

test("leaves keyboard behaviour outside the control unchanged", async ({
	page,
}) => {
	const {explorer, main, live} = await openDemo(page);

	// Feature list arrow keys still move between rows.
	const rows = page.locator("[data-ms3-list-nav]");
	await expect(rows).toHaveCount(6);
	await rows.first().focus();
	await page.keyboard.press("ArrowDown");
	await expect(rows.nth(1)).toBeFocused();

	// Arrow keys on the map still pan it (OpenLayers pans 128 px per press).
	await page.locator(".ms3-map-target").first().focus();
	await page.keyboard.press("ArrowRight");
	await expect(explorer).toHaveAttribute("data-ms3-spatial-nav-current", "");
	await expect(live).toHaveText("");

	// The explorer reads the live view: after the pan, East Gate is nearest
	// to the map centre. Let the 100 ms pan animation finish first.
	await page.waitForTimeout(400);
	await main.focus();
	await page.keyboard.press("Home");
	await expect(explorer).toHaveAttribute(
		"data-ms3-spatial-nav-current",
		"stop-east-gate",
	);
	await expect(live).toHaveText(
		/^East Gate: nearest visible stop, \d+ m [a-z-]+ of the map centre\. 6 visible stops\.$/,
	);
});

test("fits into a 320 px wide page with larger text", async ({page}) => {
	await page.setViewportSize({width: 320, height: 800});
	await page.goto("/ui/spatial-navigation");
	const explorer = page.getByRole("group", {name: "Explore by direction"});
	await expect(explorer).toBeVisible();
	// 150 % of the browser default; the demo itself uses smaller text.
	await page.addStyleTag({content: ":root {font-size: 24px !important}"});
	const overflow = await explorer.evaluate(
		(control) =>
			control.getBoundingClientRect().right -
			control.parentElement!.getBoundingClientRect().right,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
