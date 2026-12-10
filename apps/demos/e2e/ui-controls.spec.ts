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

test("mobile sorting panel stays in flow and does not obscure list entries", async ({
	page,
}) => {
	await page.setViewportSize({width: 390, height: 844});
	await page.goto("/ui/spatial-navigation");
	await page.locator(".ms3-features-sorting button").click();
	const panel = page.locator(".ms3-filter-toggle-control__panel");
	const input = page.locator(".ms3-query-input-with-label__input");
	const firstEntry = page
		.locator(".ms3-list__item > button.ms3-list__item__head")
		.first();
	await expect(panel).toBeVisible();
	await expect(firstEntry).toBeVisible();
	const panelBox = await panel.boundingBox();
	const inputBox = await input.boundingBox();
	const entryBox = await firstEntry.boundingBox();
	expect(panelBox).not.toBeNull();
	expect(inputBox).not.toBeNull();
	expect(entryBox).not.toBeNull();
	expect(panelBox!.y).toBeGreaterThanOrEqual(inputBox!.y + inputBox!.height);
	expect(entryBox!.y).toBeGreaterThanOrEqual(panelBox!.y + panelBox!.height);
});
