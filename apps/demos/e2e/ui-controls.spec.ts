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

test("the focused map skip link leaves the mobile share button uncovered", async ({
	page,
}) => {
	await page.route(
		/\/tiles\/osm\/|https:\/\/tile\.openstreetmap\.org\//,
		(route) => route.fulfill({status: 204}),
	);
	await page.setViewportSize({width: 390, height: 844});
	await page.goto("/ui/full");
	await page.locator(".ms3-list__item button").first().press("Enter");
	await page
		.getByRole("button", {name: "Informationsdialog schließen"})
		.click();

	const skip = page.getByRole("button", {name: "Zur Karte springen"});
	const share = page.locator(".ms3-map-overlay__button--share-link");
	await expect(share).toBeVisible();
	await skip.focus();
	await expect(skip).toBeFocused();
	const linkBox = await skip.boundingBox();
	const shareBox = await share.boundingBox();
	expect(linkBox!.x).toBeGreaterThanOrEqual(shareBox!.x + shareBox!.width);
	await skip.press("Enter");
	await expect(page.locator(".ms3-map-target")).toBeFocused();
});
