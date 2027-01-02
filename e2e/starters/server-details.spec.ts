import {expect, test} from "@playwright/test";

import {startHost} from "./server-details/host";

const DETAILS = "Open daily from 10 to 18";

let host: Awaited<ReturnType<typeof startHost>>;

test.beforeAll(async () => {
	host = await startHost();
});
test.beforeEach(() => {
	host.requests.length = 0;
});
test.afterAll(() => host?.close());

for (const width of [390, 1280]) {
	for (const {name, query, serverRequests} of [
		{
			name: "does not contact their origin",
			query: "feature=skipped",
			serverRequests: [],
		},
		{
			name: "gets no answer from their origin",
			query: "listed&feature=never",
			serverRequests: ["server /never"],
		},
		{
			name: "gets too much from their origin",
			query: "listed&feature=large",
			serverRequests: ["server /large"],
		},
		{
			name: "gets no answer from the list source",
			query: "listed&silent-source&feature=skipped",
			serverRequests: [],
		},
	]) {
		test(`the browser loads details if the server ${name} (${width}px)`, async ({
			page,
		}) => {
			const errors: string[] = [];
			page.on("pageerror", (error) => errors.push(error.message));
			page.on("console", (message) => {
				if (message.type() === "error") errors.push(message.text());
			});
			await page.setViewportSize({width, height: 900});

			// Hold the script back to see the page as the server sent it.
			let startScript = () => {};
			const scriptStarts = new Promise<void>((resolve) => {
				startScript = resolve;
			});
			await page.route("**/client.js", async (route) => {
				await scriptStarts;
				await route.continue();
			});
			await page.goto(`${host.origin}/?${query}`, {waitUntil: "commit"});
			await expect(page.locator("#embed .ms3-wrapper")).toBeAttached();
			expect(await page.content()).not.toContain(DETAILS);
			expect(host.requests).toEqual(serverRequests);

			startScript();
			await expect(page.getByText(DETAILS)).toBeVisible();
			const id = query.split("feature=")[1];
			expect(host.requests).toEqual([
				...serverRequests,
				`browser /${id}`,
			]);
			expect(errors).toEqual([]);
		});
	}
}

test("the server loads details from a listed origin", async ({page}) => {
	await page.goto(`${host.origin}/?listed&feature=skipped`);
	await expect(page.getByText(DETAILS)).toBeVisible();
	expect(host.requests).toEqual(["server /skipped"]);
});
