import {expect, test} from "@playwright/test";

test("mobile sorting select meets the minimum target height", async ({
	page,
}) => {
	await page.setViewportSize({width: 390, height: 844});
	await page.goto("/ui/full");
	await page.locator(".ms3-features-sorting button").click();
	const select = page.locator(".ms3-features-sorting select");
	await expect(select).toBeVisible();
	const bounds = await select.boundingBox();
	expect(bounds?.height).toBeGreaterThanOrEqual(24);
});

for (const {name, width, height} of [
	{name: "desktop", width: 1280, height: 800},
	{name: "phone", width: 320, height: 640},
]) {
	test(`the location error leaves the map controls in place (${name})`, async ({
		page,
	}) => {
		await page.setViewportSize({width, height});
		await page.goto("/ui/full");
		// Hosts choose the root font size; the card must not shrink with it.
		await page.addStyleTag({content: "html { font-size: 10px; }"});

		const button = page.locator(".ms3-map-overlay__button--geo-location");
		await expect(button).toBeVisible();
		// Relative to each other: the attribution below them loads later.
		const gapToZoom = () =>
			button.evaluate((element) => {
				const zoom = element
					.closest(".ms3-map-overlay")!
					.querySelector(".ms3-map-overlay-combined-buttons")!;
				return (
					element.getBoundingClientRect().top -
					zoom.getBoundingClientRect().bottom
				);
			});
		const gap = await gapToZoom();

		// Playwright denies the location unless a test grants it.
		await button.click();
		const card = page.locator(".ms3-async-status--overlay");
		await expect(card).toBeVisible();
		expect(await gapToZoom()).toBeCloseTo(gap);

		const layout = await card.evaluate((element) => {
			const box = (node: Element) => {
				const {left, right, top, bottom} = node.getBoundingClientRect();
				return {left, right, top, bottom};
			};
			const text = document.createRange();
			text.selectNodeContents(
				element.querySelector(".ms3-async-status__message")!,
			);
			return {
				card: box(element),
				close: box(element.querySelector("button")!),
				map: box(element.closest(".ms3-map-overlay")!),
				button: box(
					document.querySelector(
						".ms3-map-overlay__button--geo-location",
					)!,
				),
				textRight: Math.max(
					...Array.from(text.getClientRects(), ({right}) => right),
				),
			};
		});
		expect(layout.textRight).toBeLessThanOrEqual(layout.close.left);
		expect(layout.card.left).toBeGreaterThanOrEqual(layout.map.left);
		expect(layout.card.top).toBeGreaterThanOrEqual(layout.map.top);
		expect(layout.card.right).toBeLessThanOrEqual(layout.button.left);

		await card.getByRole("button").click();
		await expect(card).toBeHidden();
	});
}
