import {type Page, expect, test} from "@playwright/test";

const SIZES = {
	desktop: {width: 1280, height: 800},
	phone: {width: 390, height: 780},
	// Phones in landscape, below the bars of the browser.
	landscape: {width: 667, height: 331},
	wideLandscape: {width: 844, height: 340},
	// A window of 1280 × 1024 at 400 % zoom.
	reflow: {width: 320, height: 256},
};

async function open(page: Page, size: keyof typeof SIZES) {
	await page.setViewportSize(SIZES[size]);
	await page.goto("/ui/host-slots");
	await expect(page.locator(".ms3-list__item")).toHaveCount(4, {
		timeout: 20_000,
	});
}

async function enlargeMap(page: Page) {
	await page.getByRole("button", {name: "Enlarge the map"}).focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog")).toBeVisible();
}

const bounds = async (page: Page, selector: string) => {
	const {x, y, width, height} = (await page.locator(selector).boundingBox())!;
	return {left: x, top: y, right: x + width, bottom: y + height, height};
};

const scrollsSideways = (page: Page, selector: string) =>
	page
		.locator(selector)
		.evaluate(({scrollWidth, clientWidth}) => scrollWidth > clientWidth);

/** Classes of the elements that lie over an element. */
const coveredBy = (page: Page, selector: string) =>
	page.locator(selector).evaluate((target) => {
		const {left, right, top, bottom} = target.getBoundingClientRect();
		const others = new Set<string>();
		for (let x = left + 5; x < right; x += 10) {
			for (let y = top + 5; y < Math.min(bottom, innerHeight); y += 10) {
				const element = document.elementFromPoint(x, y);
				if (!target.contains(element)) {
					others.add(element?.className ?? "nothing");
				}
			}
		}
		return [...others];
	});

for (const size of ["desktop", "phone"] as const) {
	test.describe(size, () => {
		test.beforeEach(({page}) => open(page, size));

		test("Tab loops from the header to the footer of the large map, Escape leads back", async ({
			page,
		}) => {
			await enlargeMap(page);
			const opener = page.locator(".ms3-app-header .ms3-button--primary");
			await expect(opener).toHaveText("Back to the page");
			await expect(opener).toBeFocused();

			const first = page.getByRole("button", {name: "Next hut"});
			const last = page
				.locator(".ms3-app-footer")
				.getByRole("link", {name: "Legal notice"});
			await first.focus();
			await page.keyboard.press("Shift+Tab");
			await expect(last).toBeFocused();
			await page.keyboard.press("Shift+Tab");
			await expect(
				page.locator(".ms3-main-container :focus"),
			).toBeVisible();
			await last.focus();
			await page.keyboard.press("Tab");
			await expect(first).toBeFocused();

			await page.keyboard.press("Escape");
			await expect(page.getByRole("dialog")).toBeHidden();
			await expect(opener).toHaveText("Enlarge the map");
			await expect(opener).toBeFocused();
		});

		test("the large map fits between the header and the footer", async ({
			page,
		}) => {
			await enlargeMap(page);
			const header = await bounds(page, ".ms3-app-header");
			const map = await bounds(page, ".ms3-map-target");
			const footer = await bounds(page, ".ms3-app-footer");
			expect(header.top).toBe(0);
			expect(map.top).toBeGreaterThanOrEqual(header.bottom);
			expect(map.bottom).toBeLessThanOrEqual(footer.top);
			expect(footer.bottom).toBe(SIZES[size].height);
		});

		test("a header control selects places in the large map and keeps the focus", async ({
			page,
		}) => {
			await enlargeMap(page);
			const next = page.getByRole("button", {name: "Next hut"});
			const status = page.locator(".ms3-app-footer").getByRole("status");
			await next.focus();
			await page.keyboard.press("Enter");
			await expect(status).toHaveText("Selected: Larch Hut, 1640 m");
			await expect(
				page.getByRole("heading", {name: "Larch Hut"}),
			).toBeVisible();
			await expect(next).toBeFocused();
			await page.keyboard.press("Enter");
			await expect(status).toHaveText("Selected: Marmot Hut, 1910 m");
			await expect(next).toBeFocused();
		});

		test("Tab reaches the whole large map while the details are open", async ({
			page,
		}) => {
			await enlargeMap(page);
			await page.getByRole("button", {name: "Next hut"}).press("Enter");
			await expect(
				page.getByRole("heading", {name: "Larch Hut"}),
			).toBeVisible();
			const parts = [
				".ms3-app-header",
				".ms3-map-target",
				".ms3-map-overlay",
				".ms3-feature-selection-info",
				".ms3-app-footer",
			];
			const reached = new Set<string | undefined>();
			for (let i = 0; i < 20; i++) {
				await page.keyboard.press("Tab");
				reached.add(
					await page.evaluate(
						(selectors) =>
							selectors.find((selector) =>
								document.activeElement?.closest(selector),
							),
						parts,
					),
				);
			}
			expect([...reached].sort()).toEqual([...parts].sort());
		});

		test("a header control selects places on the page and keeps the focus", async ({
			page,
		}) => {
			const next = page.getByRole("button", {name: "Next hut"});
			const status = page.locator(".ms3-app-footer").getByRole("status");
			await next.focus();
			for (const hut of ["Larch Hut", "Marmot Hut"]) {
				await page.keyboard.press("Enter");
				await expect(status).toContainText(`Selected: ${hut}`);
				await expect(
					page.locator(".ms3-list__item--selected"),
				).toContainText(hut);
				await expect(next).toBeFocused();
				await expect(next).toBeInViewport({ratio: 1});
			}
		});

		test("screen readers get the messages of the app in the large map", async ({
			page,
		}) => {
			await enlargeMap(page);
			await expect(
				page
					.getByRole("log")
					.filter({hasText: "Escape"})
					// Role locators do not know that this hides an element.
					.and(page.locator(":not([inert] *)")),
			).toHaveCount(1);
		});

		test("the next page can scroll after the large map", async ({page}) => {
			await page.goto("/ui/full");
			await page.evaluate(() => {
				history.pushState(null, "", "/ui/host-slots");
				dispatchEvent(new PopStateEvent("popstate"));
			});
			await enlargeMap(page);
			await expect(page.locator("html")).toHaveCSS(
				"overflow-y",
				"hidden",
			);
			await page.goBack();
			await expect(page.getByRole("dialog")).toHaveCount(0);
			await expect(page.locator("html")).not.toHaveCSS(
				"overflow-y",
				"hidden",
			);
		});

		test("a header control moves the focus to the map", async ({page}) => {
			await page.getByRole("button", {name: "Go to the map"}).focus();
			await page.keyboard.press("Enter");
			await expect(page.locator(".ms3-map-target")).toBeFocused();
		});

		test("a control on the map takes clicks", async ({page}) => {
			const showHuts = page.getByRole("checkbox", {name: "Show huts"});
			await expect(showHuts).toBeChecked();
			// Fails if the click goes through to the map.
			await showHuts.click();
			await expect(showHuts).not.toBeChecked();

			const map = await bounds(page, ".ms3-map-target");
			const control = await bounds(page, ".host-slots-demo__switch");
			expect(control.left).toBeGreaterThan(map.left);
		});
	});
}

for (const size of ["desktop", "landscape"] as const) {
	test(`a menu of the header opens above the whole app (${size})`, async ({
		page,
	}) => {
		await open(page, size);
		await page.locator(".ms3-app-header").evaluate((header) => {
			header.insertAdjacentHTML(
				"beforeend",
				'<div id="menu" style="position: absolute; inset: 100% 0 auto; height: 320px"></div>',
			);
		});
		await page.locator("#menu").scrollIntoViewIfNeeded();
		expect(await coveredBy(page, "#menu")).toEqual([]);
		await enlargeMap(page);
		expect(await coveredBy(page, "#menu")).toEqual([]);
	});
}

test("the map controls have room in a low window", async ({page}) => {
	await open(page, "wideLandscape");
	await enlargeMap(page);
	// Stands below the zoom buttons and comes a moment later.
	await expect(page.getByText("OpenStreetMap contributors")).toBeVisible();
	const exit = await page
		.getByRole("button", {name: "close full screen"})
		.boundingBox();
	const zoomIn = await page
		.getByRole("button", {name: "zoom in"})
		.boundingBox();
	expect(exit!.y + exit!.height).toBeLessThanOrEqual(zoomIn!.y);
});

for (const size of ["landscape", "reflow"] as const) {
	test.describe(`low window (${size})`, () => {
		test.beforeEach(({page}) => open(page, size));

		test("the header covers no map control on the page", async ({page}) => {
			await page
				.getByRole("button", {name: "zoom in"})
				.click({trial: true, timeout: 5000});
		});

		test("the details stay in the window and hide no control", async ({
			page,
		}) => {
			await enlargeMap(page);
			await page.getByRole("button", {name: "Next hut"}).press("Enter");
			const details = page.getByRole("region", {name: "Larch Hut"});
			await expect(details).toBeVisible();
			await expect
				.poll(
					async () =>
						(await bounds(page, ".ms3-panel-container")).bottom,
				)
				.toBe(SIZES[size].height);
			await expect(
				page.getByRole("heading", {name: "Larch Hut"}),
			).toBeInViewport({ratio: 1});

			const controls = page.locator(
				".ms3-map-overlay :is(button, input):visible",
			);
			expect(await controls.count()).toBeGreaterThan(5);
			for (const control of await controls.all()) {
				// Fails if something else covers the control.
				await control.click({trial: true, timeout: 5000});
			}

			// The keyboard gets to see them, too.
			await page.locator(".ms3-map-target").focus();
			for (let i = await controls.count(); i > 0; i--) {
				await page.keyboard.press("Tab");
				await expect(page.locator(":focus")).toBeInViewport();
				const isFree = await page
					.locator(":focus")
					.evaluate((control) => {
						const {x, y, width, height} =
							control.getBoundingClientRect();
						return control.contains(
							document.elementFromPoint(
								x + width / 2,
								y + height / 2,
							),
						);
					});
				expect(isFree).toBe(true);
			}
		});
	});
}

test.describe("large screen", () => {
	test.beforeEach(({page}) => open(page, "desktop"));

	test("the columns stand beside the list, as wide as the host wants", async ({
		page,
	}) => {
		await page.addStyleTag({
			content: ":root { --ms3-marginal-width: 200px; }",
		});
		await page
			.getByText("Larch Hut")
			.evaluate((name) => name.append(" with a long name".repeat(20)));
		const filters = await bounds(page, ".ms3-marginal--left");
		const list = await bounds(page, ".ms3-list-wrapper");
		const conditions = await bounds(page, ".ms3-marginal--right");
		expect(filters.right).toBeLessThanOrEqual(list.left);
		expect(conditions.left).toBeGreaterThanOrEqual(list.right);
		expect(filters.right - filters.left).toBe(200);
	});

	test("a long list of layers ends on the map", async ({page}) => {
		await page.addStyleTag({
			content:
				".ms3-app-header {height: 200px} .ms3-layer-switcher__entry {height: 800px}",
		});
		await enlargeMap(page);
		await page.getByRole("button", {name: "open layer"}).click();
		const layers = await bounds(page, ".ms3-layer-switcher-container");
		const map = await bounds(page, ".ms3-map-target");
		expect(layers.height).toBeGreaterThan(400);
		expect(layers.bottom).toBeLessThanOrEqual(map.bottom);
	});

	test("a list entry in the large map hands the focus to its details and gets it back", async ({
		page,
	}) => {
		await enlargeMap(page);
		const entry = page.getByRole("button", {name: "Marmot Hut"});
		await entry.press("Enter");
		await expect(
			page.getByRole("region", {name: "Marmot Hut"}),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(entry).toBeFocused();
	});
});

test.describe("320 px", () => {
	test.beforeEach(({page}) => open(page, "reflow"));

	test("the columns stand above and below the list", async ({page}) => {
		expect(await scrollsSideways(page, "html")).toBe(false);
		const filters = await bounds(page, ".ms3-marginal--left");
		const list = await bounds(page, ".ms3-list-wrapper");
		const conditions = await bounds(page, ".ms3-marginal--right");
		expect(filters.bottom).toBeLessThanOrEqual(list.top);
		expect(conditions.top).toBeGreaterThanOrEqual(list.bottom);

		await page.getByRole("checkbox", {name: "Summer"}).click();
		await expect(page.locator(".ms3-list__item")).toHaveCount(2);
	});

	test("the floating map button leaves the footer free", async ({page}) => {
		await page
			.locator(".ms3-app-footer")
			.getByRole("link", {name: "Legal notice"})
			.focus();
		await expect
			.poll(async () => {
				const button = await bounds(page, ".ms3-viewport-button");
				const footer = await bounds(page, ".ms3-app-footer");
				return button.bottom <= footer.top;
			})
			.toBe(true);
	});

	test("the large map keeps a usable height and the view scrolls", async ({
		page,
	}) => {
		await enlargeMap(page);
		expect(await scrollsSideways(page, ".ms3-wrapper")).toBe(false);
		const map = await bounds(page, ".ms3-map-target");
		expect(map.height).toBeGreaterThan(200);
		await page.mouse.move(10, 10);
		await page.mouse.wheel(0, 1000);
		await expect(
			page
				.locator(".ms3-app-footer")
				.getByRole("link", {name: "Legal notice"}),
		).toBeInViewport({ratio: 1});
	});

	test("the header keeps its height if the host styles it", async ({
		page,
	}) => {
		await page.addStyleTag({content: ".ms3-app-header {overflow: hidden}"});
		await enlargeMap(page);
		// The wider dialog can fit more controls on a line. Check for flex
		// shrinkage against the content at this width, after the label changes.
		const header = await bounds(page, ".ms3-app-header");
		const bar = await bounds(page, ".ms3-app-header .host-slots-demo__bar");
		expect(header.height).toBe(bar.height);
	});
});
