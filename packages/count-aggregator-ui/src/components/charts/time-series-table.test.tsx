import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import type {
	BucketMetric,
	ChartSeries,
	CountAggregatorConfig,
	Resolution,
	Station,
} from "../../types/index.js";
import {TimeSeriesTable} from "./time-series-table.js";

const HOUR = 60 * 60 * 1000;

const stationsById = new Map<number, Station>(
	[1, 2].map((id) => [
		id,
		{
			id,
			label: `Gauge ${id}`,
			originId: `sensor-${id}`,
			typeName: "waterLevelSurface",
			status: null,
		},
	]),
);

function hourlySeries(
	stationId: number,
	metric: BucketMetric,
	start: Date,
	values: number[],
): ChartSeries {
	return {
		key: `station_${stationId}_${metric}`,
		stationId,
		metric,
		values: values.map((value, index) => ({
			date: new Date(start.getTime() + index * HOUR),
			value,
		})),
	};
}

function createTable(
	chartSeries: ChartSeries[] | undefined,
	{
		resolution = "hourly",
		...configOverride
	}: Partial<CountAggregatorConfig> & {resolution?: Resolution} = {},
) {
	return (
		<CountAggregatorProvider
			config={{
				locale: "en",
				apps: {
					level: {
						id: "level",
						apiBaseUrl: "/mock",
						stationType: "waterLevelSurface",
						defaultMetric: "mean",
						displayPrecision: 1,
						valueUnit: "cm",
					},
				},
				links: {
					calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
					eventUrl: (dateYmd, eventId) =>
						`/calendar/${dateYmd}/${eventId}`,
				},
				...configOverride,
			}}
		>
			<TimeSeriesTable
				appId="level"
				selectedStationIds={[1, 2]}
				selectedMetrics={["min", "max"]}
				chartSeries={chartSeries}
				resolution={resolution}
				startDate={new Date(Date.UTC(2026, 2, 28))}
				endDate={new Date(Date.UTC(2026, 2, 29, 23))}
				stationsById={stationsById}
				dateFields="utc"
			/>
		</CountAggregatorProvider>
	);
}

const renderTable = (...parameters: Parameters<typeof createTable>) =>
	render(createTable(...parameters));

/** Cells of the rows in the table body. */
const bodyRows = () =>
	[...screen.getByRole<HTMLTableElement>("table").tBodies[0]!.rows].map(
		(row) => [...row.cells].map(({textContent}) => textContent),
	);

describe("TimeSeriesTable", () => {
	afterEach(cleanup);

	const start = new Date(Date.UTC(2026, 2, 28));

	it("renders the table only while it is open", () => {
		renderTable([hourlySeries(1, "min", start, [1])]);
		const button = screen.getByRole("button", {
			name: "Show as table",
			expanded: false,
		});
		expect(screen.queryByRole("table")).toBeNull();

		fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("true");
		expect(
			document
				.getElementById(button.getAttribute("aria-controls")!)
				?.contains(screen.getByRole("table")),
		).toBe(true);

		fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("table")).toBeNull();
	});

	it("has a caption, header cells and a scroll box that takes the focus", () => {
		renderTable([
			hourlySeries(1, "min", start, [1, 2]),
			hourlySeries(1, "max", start, [3]),
			hourlySeries(2, "min", start, [5]),
		]);
		fireEvent.click(screen.getByRole("button"));

		const name =
			"Measurements: Gauge 1, Gauge 2; Minimum, Maximum; March 28, 2026";
		const table = screen.getByRole("table", {name});
		expect(screen.getByRole("region", {name}).tabIndex).toBe(0);
		expect(
			within(table)
				.getAllByRole("columnheader")
				.map(({textContent}) => textContent),
		).toEqual(["Time", "Station", "Minimum", "Maximum"]);
		expect(within(table).getAllByRole("rowheader")).toHaveLength(6);
		expect(bodyRows()).toEqual([
			["Saturday, 03/28/2026, 12 AM", "Gauge 1", "1.0 cm", "3.0 cm"],
			["Saturday, 03/28/2026, 1 AM", "Gauge 1", "2.0 cm", "no value"],
			["Saturday, 03/28/2026, 12 AM", "Gauge 2", "5.0 cm", "no value"],
		]);
	});

	it("pages through many rows and keeps the focus on the button", () => {
		renderTable([
			hourlySeries(
				1,
				"min",
				start,
				Array.from({length: 1001}, (_, index) => index),
			),
		]);
		fireEvent.click(screen.getByRole("button", {name: "Show as table"}));
		const previous = screen.getByRole("button", {name: "Previous rows"});
		const next = screen.getByRole("button", {name: "Next rows"});

		expect(bodyRows()).toHaveLength(500);
		expect(previous.getAttribute("aria-disabled")).toBe("true");
		expect(screen.getByText("Rows 1 to 500 of 1,001")).toBeTruthy();
		fireEvent.click(previous);
		expect(bodyRows()[0]?.[2]).toBe("0.0 cm");

		next.focus();
		fireEvent.click(next);
		expect(bodyRows()[0]?.[2]).toBe("500.0 cm");
		fireEvent.click(next);
		expect(bodyRows()).toEqual([
			[expect.any(String), "Gauge 1", "1,000.0 cm"],
		]);
		expect(screen.getByText("Rows 1,001 to 1,001 of 1,001")).toBeTruthy();
		expect(next.getAttribute("aria-disabled")).toBe("true");
		expect(document.activeElement).toBe(next);
		fireEvent.click(next);
		expect(bodyRows()).toHaveLength(1);
	});

	describe("after a change of the values", () => {
		const count = (stationId: number, length: number, first = 0) =>
			hourlySeries(
				stationId,
				"min",
				start,
				Array.from({length}, (_, index) => first + index),
			);
		const openSecondPage = () => {
			const {rerender} = renderTable([count(1, 1200)]);
			fireEvent.click(
				screen.getByRole("button", {name: "Show as table"}),
			);
			const next = screen.getByRole("button", {name: "Next rows"});
			next.focus();
			fireEvent.click(next);
			expect(bodyRows()[0]?.[2]).toBe("500.0 cm");
			const scrollBox = screen.getByRole("region");
			scrollBox.scrollTo = vi.fn();
			return {next, rerender, scrollBox};
		};

		it("starts from the top for another selection", () => {
			const {rerender, scrollBox} = openSecondPage();

			rerender(createTable([count(2, 1200)]));
			expect(bodyRows()[0]).toEqual([
				"Saturday, 03/28/2026, 12 AM",
				"Gauge 2",
				"0.0 cm",
			]);
			expect(scrollBox.scrollTo).toHaveBeenCalledWith({top: 0});

			// The page of the first selection does not come back either.
			rerender(createTable([count(1, 1200)]));
			fireEvent.click(screen.getByRole("button", {name: "Next rows"}));
			expect(bodyRows()[0]?.[2]).toBe("500.0 cm");
		});

		it("keeps the page when values of the same selection are loaded again", () => {
			const {next, rerender, scrollBox} = openSecondPage();

			rerender(createTable([count(1, 1200, 1)]));
			expect(bodyRows()[0]?.[2]).toBe("501.0 cm");
			expect(scrollBox.scrollTo).not.toHaveBeenCalled();
			expect(document.activeElement).toBe(next);
		});

		it("moves the focus to the table when the paging buttons disappear", () => {
			const {rerender, scrollBox} = openSecondPage();

			rerender(createTable([count(2, 20)]));
			expect(
				screen.queryByRole("button", {name: "Next rows"}),
			).toBeNull();
			expect(document.activeElement).toBe(scrollBox);
		});

		it("does not take the focus otherwise", () => {
			const {next, rerender} = openSecondPage();
			next.blur();

			rerender(createTable([count(2, 20)]));
			expect(document.activeElement).toBe(document.body);
		});

		it("scrolls up on the first page, too", () => {
			const {rerender, scrollBox} = openSecondPage();
			fireEvent.click(
				screen.getByRole("button", {name: "Previous rows"}),
			);
			vi.mocked(scrollBox.scrollTo).mockClear();

			rerender(createTable([count(2, 1200)]));
			expect(scrollBox.scrollTo).toHaveBeenCalledWith({top: 0});
		});
	});

	it("names the period of its rows, not that of the chart", () => {
		renderTable([
			hourlySeries(
				1,
				"min",
				start,
				Array.from({length: 24 * 40}, () => 1),
			),
		]);
		fireEvent.click(screen.getByRole("button"));

		expect(
			screen.getByRole("table", {
				name: "Measurements: Gauge 1; Minimum; March 28, 2026 to May 6, 2026",
			}),
		).toBeTruthy();
	});

	it("has no paging for rows that fit on one page", () => {
		renderTable([
			hourlySeries(
				1,
				"min",
				start,
				Array.from({length: 500}, () => 1),
			),
		]);
		fireEvent.click(screen.getByRole("button"));

		expect(bodyRows()).toHaveLength(500);
		expect(screen.queryByRole("button", {name: "Next rows"})).toBeNull();
	});

	it("uses the German texts and overrides", () => {
		renderTable([hourlySeries(1, "min", start, [1])], {
			locale: "de",
			translations: {"table.station": "Pegel"},
		});
		fireEvent.click(
			screen.getByRole("button", {name: "Als Tabelle anzeigen"}),
		);

		expect(
			screen
				.getAllByRole("columnheader")
				.map(({textContent}) => textContent),
		).toEqual(["Zeitpunkt", "Pegel", "Minimum"]);
	});

	it.each([
		[undefined],
		[[]],
		[[hourlySeries(1, "min", start, [])]],
		[[hourlySeries(1, "min", new Date(Number.NaN), [1])]],
	])("renders nothing without measurements (%#)", (chartSeries) => {
		renderTable(chartSeries);
		expect(screen.queryByRole("button")).toBeNull();
	});
});
