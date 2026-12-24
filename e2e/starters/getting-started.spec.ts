import {expect, test} from "@playwright/test";

test("the files in docs/getting-started.md show a map and a list", async ({
	page,
}) => {
	// Vite prepares the dependencies on the first visit.
	test.setTimeout(90_000);
	let tiles = 0;
	await page.route("https://tile.openstreetmap.org/**", (route) => {
		tiles++;
		return route.abort();
	});
	await page.goto("/");

	await expect(page.locator(".ol-viewport canvas").first()).toBeVisible({
		timeout: 60_000,
	});
	await expect(page.locator(".ms3-list__item")).toHaveText([
		/Town hall/,
		/Central station/,
	]);
	expect(tiles).toBeGreaterThan(0);

	// The icon of the town hall is drawn on the map.
	await expect
		.poll(
			() =>
				page.evaluate(() =>
					[
						...document.querySelectorAll<HTMLCanvasElement>(
							".ol-viewport canvas",
						),
					].some((canvas) =>
						canvas
							.getContext("2d")
							?.getImageData(0, 0, canvas.width, canvas.height)
							.data.some((value) => value > 0),
					),
				),
			{timeout: 20_000},
		)
		.toBe(true);
});
