import {type Page, expect, test} from "@playwright/test";

/** Pick the first two counters and open the result step. */
async function openComparison(page: Page) {
	await page.goto("/count-aggregator");
	const stationSelect = page.getByRole("combobox");
	for (let index = 0; index < 2; index++) {
		await stationSelect.fill("Example");
		await stationSelect.press("Enter");
	}
	await page.getByRole("button", {name: "Next"}).click();
}

test.describe("count-aggregator demos", () => {
	test("renders the stepped wizard result against the mock API", async ({
		page,
	}) => {
		await page.goto("/count-aggregator");

		await expect(
			page.getByRole("heading", {name: "Count aggregator"}),
		).toBeVisible();
		await expect(
			page.getByText(
				/embeddable reporting flow for public time series data/i,
			),
		).toBeVisible();

		const stationSelect = page.getByRole("combobox");
		await stationSelect.fill("Example");
		await stationSelect.press("Enter");

		await page.getByRole("button", {name: "Next"}).click();

		await expect(
			page.getByRole("button", {name: "Change selection"}),
		).toBeVisible();
		await expect(page.getByText("Selected stations:")).toBeVisible();
		await expect(page.getByText("Example Counter A").first()).toBeVisible();
		await expect(page.getByText("Selected interval:")).toBeVisible();

		await expect(
			page.locator(".msp-count-aggregator svg.recharts-surface"),
		).toBeVisible();
		await expect(page.getByRole("link", {name: /csv/i})).toHaveAttribute(
			"href",
			/\/mock\/msp\/public\/count-aggregator\/bicycleSensorTotal\/values\/.+format=csv/,
		);

		// This must work against a plain static server, including native CSV links.
		const csvUrl = await page
			.getByRole("link", {name: /csv/i})
			.getAttribute("href");
		const csv = await page.evaluate(async (url) => {
			const response = await fetch(url!);
			return {
				type: response.headers.get("Content-Type"),
				body: await response.text(),
			};
		}, csvUrl);
		expect(csv.type).toContain("text/csv");
		expect(csv.body).toContain("Zeitpunkt;Station;Wert");

		const download = page.waitForEvent("download");
		await page.getByRole("link", {name: /csv/i}).click();
		expect((await download).suggestedFilename()).toMatch(/\.csv$/);
	});

	test("lists the rows of the CSV export in the same order", async ({
		page,
	}) => {
		await openComparison(page);

		const showTable = page.getByRole("button", {name: "Show as table"});
		await expect(showTable).toHaveAttribute("aria-expanded", "false");
		await expect(page.getByRole("table")).toHaveCount(0);
		await showTable.press("Enter");
		await expect(
			page.getByRole("table", {
				name: /^Measurements: Example Counter A, Example Counter B; Sum; /,
			}),
		).toBeVisible();

		const csvRows = await page.evaluate(
			async (url) => {
				const body = await (await fetch(url!)).text();
				return body
					.trim()
					.split("\n")
					.slice(1)
					.map((line) => {
						const [datetime, station, value] = line.split(";");
						const [year, month, day] = datetime!
							.slice(0, 10)
							.split("-");
						return [
							`${month}/${day}/${year}`,
							station,
							Number(value),
						];
					});
			},
			await page.getByRole("link", {name: /csv/i}).getAttribute("href"),
		);
		const tableRows = await page
			.locator("tbody tr")
			.evaluateAll((rows) =>
				(rows as HTMLTableRowElement[]).map(({cells}) => [
					cells[0]!.textContent.split(", ")[1],
					cells[1]!.textContent,
					Number(cells[2]!.textContent.replace(/\D/g, "")),
				]),
			);
		expect(tableRows.length).toBeGreaterThan(1);
		expect(tableRows).toEqual(csvRows);
	});

	test("announces the value that the arrow keys select", async ({page}) => {
		await openComparison(page);
		const chart = page.getByRole("application", {
			name: /^Chart: Example Counter A, Example Counter B; Sum; /,
		});
		const announcement = page
			.locator(".msp-count-aggregator [aria-live='polite']")
			.filter({hasText: "Example Counter A: "});

		// A pointer that rests on the chart must not hold the selection.
		await chart.hover();
		await chart.focus();
		const texts = [];
		for (let index = 0; index < 3; index++) {
			await chart.press("ArrowRight");
			await expect(announcement).toHaveText(
				/^\w+, \d{2}\/\d{2}\/\d{4}\. Example Counter A: [\d,]+; Example Counter B: [\d,]+$/,
			);
			texts.push(await announcement.textContent());
		}
		expect(new Set(texts).size).toBe(3);
	});

	test("keeps an open table inside its box on a phone", async ({page}) => {
		await page.setViewportSize({width: 320, height: 640});
		await openComparison(page);
		await page.getByRole("button", {name: "Show as table"}).click();

		const box = page.getByRole("region", {name: /^Measurements: /});
		await expect(box).toBeVisible();
		await box.press("End");
		await expect
			.poll(() => box.evaluate(({scrollTop}) => scrollTop))
			.toBeGreaterThan(0);
		expect(
			await page.evaluate(
				() =>
					document.documentElement.scrollWidth -
					document.documentElement.clientWidth,
			),
		).toBe(0);
	});

	test("headless demo loads values with host-owned UI", async ({page}) => {
		await page.goto("/count-aggregator/headless");

		await expect(
			page.getByRole("heading", {name: "Count aggregator (headless)"}),
		).toBeVisible();
		await expect(
			page.getByText(/@mapsight\/count-aggregator-ui\/headless/),
		).toBeVisible();

		const firstStation = page
			.locator(".count-aggregator-headless__station-list label")
			.first();
		await expect(firstStation).toBeVisible();
		await firstStation.click();

		await page.getByRole("button", {name: "Load daily values"}).click();

		await expect(
			page.locator(".count-aggregator-headless__table tbody tr").first(),
		).toBeVisible();
	});
});
