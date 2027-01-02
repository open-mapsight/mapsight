import {expect, test} from "@playwright/test";

test("home route mounts Mapsight map UI", async ({page}) => {
	await page.goto("/");
	await expect(page.locator(".ol-viewport")).toBeVisible({
		timeout: 30_000,
	});
});

test("about route has no map", async ({page}) => {
	await page.goto("/about");
	await expect(page.getByRole("heading", {name: "About"})).toBeVisible();
	await expect(page.locator(".ol-viewport")).toHaveCount(0);
});

test("the map page fits the window on every visit", async ({page}) => {
	const app = page.locator(".ms3-wrapper");
	await page.goto("/");
	await expect(app).toHaveClass(/--desktop/, {timeout: 30_000});

	await page.getByRole("link", {name: "About"}).click();
	await expect(app).toHaveCount(0);
	await page.getByRole("link", {name: "Map", exact: true}).click();
	await expect(app).toHaveClass(/--desktop/);

	await page.setViewportSize({width: 390, height: 800});
	await expect(app).toHaveClass(/--mobile/);
});
