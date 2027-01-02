import {type Page, expect, test} from "@playwright/test";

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

/** Collects what goes wrong in the page. */
function collectErrors(page: Page) {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

/** Opens the page as the server sent it, and returns what starts its script. */
async function openWithoutScript(page: Page, query: string) {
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
	return startScript;
}

/** React has taken over the page: the server cannot draw the map. */
const expectHydrated = (page: Page) =>
	expect(page.locator(".ol-layers")).toBeAttached({timeout: 30_000});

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
			const errors = collectErrors(page);
			await page.setViewportSize({width, height: 900});

			const startScript = await openWithoutScript(page, query);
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

for (const width of [390, 1280]) {
	test(`the time filter uses dates that were entered before the script started (${width}px)`, async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await page.setViewportSize({width, height: 900});
		const startScript = await openWithoutScript(page, "");
		const from = page.getByLabel("from");
		const to = page.getByLabel("to", {exact: true});
		await from.fill("2026-05-02");
		await to.fill("2026-05-02");

		startScript();
		await expectHydrated(page);
		await expect(from).toHaveValue("2026-05-02");
		await expect(to).toHaveValue("2026-05-02");
		await expect(page.getByText("Museum")).toHaveCount(3);
		await page.getByRole("button", {name: "show", exact: true}).click();
		await expect(page.getByText("Museum")).toHaveText(["Museum never"]);
		expect(errors).toEqual([]);
	});
}

test("a date that is half typed when the script starts can be completed", async ({
	page,
}) => {
	// On wider pages the filter moves below the list then, and the cursor in the
	// date goes back to the month.
	await page.setViewportSize({width: 390, height: 900});
	const startScript = await openWithoutScript(page, "");
	const from = page.getByLabel("from");
	await from.focus();
	await page.keyboard.type("0502");

	startScript();
	await expectHydrated(page);
	await page.keyboard.type("2026");
	await expect(from).toHaveValue("2026-05-02");
});
