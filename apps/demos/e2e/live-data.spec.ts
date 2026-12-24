import {type Page, expect, test} from "@playwright/test";

const START = new Date("2026-05-04T12:00:00Z");

/** Requests to the demo server that the page logs, newest first. */
const getAnswers = (page: Page) =>
	page.locator(".live-data-demo__log tbody td:last-child").allInnerTexts();

test.beforeEach(async ({page}) => {
	await page.clock.install({time: START});
	await page.goto("/ui/live-data");
	await expect(page.locator(".ms3-data-age")).toHaveText(/Data loaded: /);
	// OpenLayers measures the canvas once while the page is idle, in a loop that
	// ends by `performance.now()`. That stands still during `runFor()`, and the
	// page would hang. So let every call move it a little.
	await page.evaluate(() => {
		const now = performance.now.bind(performance);
		let calls = 0;
		performance.now = () => now() + ++calls * 0.1;
	});
});

test("waits longer while the server is down and says that the data is old", async ({
	page,
}) => {
	const line = page.locator(".ms3-data-age");
	await page.getByLabel("The server is down").check();
	await page.clock.runFor(30_000);
	await expect(line).toHaveText(/Data may be out of date/);
	const failed = await getAnswers(page);
	expect(failed.filter((answer) => answer === "Error 503")).toHaveLength(2);

	await page.getByLabel("The server is down").uncheck();
	await page.getByRole("button", {name: "Try again"}).click();
	await page.clock.runFor(1000);
	await expect(line).not.toHaveText(/Data may be out of date/);
	expect((await getAnswers(page))[0]).toBe("Data");
});

for (const [name, viewport] of [
	["desktop", {width: 1280, height: 900}],
	["phone", {width: 320, height: 640}],
] as const) {
	test(`the line covers no control on ${name}`, async ({page}) => {
		await page.setViewportSize(viewport);
		await page.getByLabel("The server is down").check();
		await page.clock.runFor(30_000);
		const line = page.locator(".ms3-data-age--stale");
		await line.scrollIntoViewIfNeeded();
		const covered = await line.evaluate((element) => {
			const box = element.getBoundingClientRect();
			return [
				...document.querySelectorAll(
					".ms3-wrapper :is(button, a, .ms3-attribution)",
				),
			]
				.filter((control) => {
					const {left, right, top, bottom, width} =
						control.getBoundingClientRect();
					return (
						width > 0 &&
						left < box.right &&
						right > box.left &&
						top < box.bottom &&
						bottom > box.top
					);
				})
				.map((control) => control.className);
		});
		expect(covered).toEqual([]);
	});
}
