import {expect, test} from "@playwright/test";

test.beforeEach(async ({page}) => {
	await page.goto("/ui/viewport");
	await expect(
		page.getByRole("group", {name: "Suggested layers"}),
	).toBeVisible();
});

for (const [orientation, width, height, top, right, bottom, left] of [
	["portrait", 390, 844, 47, 0, 34, 0],
	["landscape", 844, 390, 0, 44, 21, 48],
] as const) {
	test(`${orientation} keeps controls and content inside simulated safe edges`, async ({
		page,
	}) => {
		await page.setViewportSize({width, height});
		await page.addStyleTag({
			content: `.ms3-safe-area {
			--ms3-safe-area-inset-top: ${top}px;
			--ms3-safe-area-inset-right: ${right}px;
			--ms3-safe-area-inset-bottom: ${bottom}px;
			--ms3-safe-area-inset-left: ${left}px;
		}`,
		});
		const wrapper = page.locator(".ms3-wrapper");
		await expect(wrapper).toHaveCSS("top", `${top}px`);
		expect(await wrapper.boundingBox()).toEqual({
			x: left,
			y: top,
			width: width - left - right,
			height: height - top - bottom,
		});
		for (const selector of [
			".ms3-viewport-bar",
			".ms3-map-overlay__button",
			".ms3-attribution",
			".ms3-bottom-sheet",
		]) {
			const box = (await page.locator(selector).boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(left);
			expect(box.y).toBeGreaterThanOrEqual(top);
			expect(box.x + box.width).toBeLessThanOrEqual(width - right);
			expect(box.y + box.height).toBeLessThanOrEqual(height - bottom);
		}
		await expect(page.locator(".ms3-map-overlay")).toHaveCSS("left", "0px");
		await expect(page.locator(".ms3-bottom-sheet")).toHaveCSS(
			"padding-bottom",
			"0px",
		);
		await wrapper.evaluate((el) =>
			el.classList.remove("ms3-wrapper--mapOnly"),
		);
		await expect(page.locator(".ms3-map-overlay")).toHaveCSS(
			"left",
			`${left}px`,
		);
		await expect(page.locator(".ms3-map-overlay")).toHaveCSS(
			"top",
			`${top}px`,
		);
		await expect(page.locator(".ms3-bottom-sheet")).toHaveCSS(
			"padding-bottom",
			`${bottom}px`,
		);
		await page
			.locator("main")
			.evaluate((el) => el.classList.remove("ms3-safe-area"));
		await expect(page.locator(".ms3-bottom-sheet")).toHaveCSS(
			"padding-bottom",
			"0px",
		);
	});
}

test("keyboard toggles mixed, all and individual layers without moving focus", async ({
	page,
}) => {
	const all = page.getByRole("button", {name: "All shapes"});
	const rings = page.getByRole("button", {name: "Rings"});
	await expect(all).toHaveAttribute("aria-pressed", "mixed");
	await page.keyboard.press("Tab");
	await expect(all).toBeFocused();
	await expect(all).toHaveCSS("outline-style", "solid");
	await page.keyboard.press("Space");
	await expect(all).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator("output")).toHaveText("2 of 2 layers visible");
	await page.keyboard.press("Enter");
	await expect(all).toHaveAttribute("aria-pressed", "false");
	await expect(page.locator("output")).toHaveText("0 of 2 layers visible");
	await page.keyboard.press("Tab");
	await expect(rings).toBeFocused();
	await page.keyboard.press("Space");
	await expect(rings).toBeFocused();
	await expect(all).toHaveAttribute("aria-pressed", "mixed");
	await page.keyboard.press("Shift+Tab");
	await expect(all).toBeFocused();
});

test("a wrapping bar scrolls between the header and the safe bottom edge", async ({
	page,
}) => {
	await page.setViewportSize({width: 844, height: 390});
	await page.addStyleTag({
		content: `.ms3-viewport-bar {
			--ms3-fullscreen-top: 250px;
			--ms3-safe-area-inset-bottom: 21px;
			max-width: 180px;
		}`,
	});
	const bar = page.getByRole("group", {name: "Suggested layers"});
	const box = (await bar.boundingBox())!;
	expect(box.y).toBeGreaterThanOrEqual(250);
	expect(box.y + box.height).toBeLessThanOrEqual(390 - 21);
	expect(await bar.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
		true,
	);
	const last = bar.getByRole("button").last();
	await last.focus();
	await expect(last).toBeInViewport({ratio: 1});
});

test("enlarged labels wrap without horizontal scrolling", async ({page}) => {
	await page.setViewportSize({width: 320, height: 568});
	await page.addStyleTag({content: ".ms3-viewport-bar {font-size: 32px}"});
	const bar = page.getByRole("group", {name: "Suggested layers"});
	expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
		true,
	);
	const buttons = bar.getByRole("button");
	expect((await buttons.last().boundingBox())!.y).toBeGreaterThan(
		(await buttons.first().boundingBox())!.y,
	);
	for (const button of await buttons.all()) {
		await page.keyboard.press("Tab");
		await expect(button).toBeFocused();
		await expect(button).toBeInViewport({ratio: 1});
	}
});
