import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import type {
	AggregatedValuesData,
	CountAggregatorConfig,
	Station,
	StationValue,
} from "../../types/index.js";
import {ChartTypeSelect} from "./chart-type-select.js";
import {ResultStep} from "./result-step.js";

vi.mock("../charts/time-series-chart.js", async (importActual) => {
	const actual =
		await importActual<typeof import("../charts/time-series-chart.js")>();

	return {
		...actual,
		TimeSeriesChart({breakAtGaps}: {breakAtGaps?: boolean}) {
			return (
				<div
					data-testid="time-series-chart"
					data-break-at-gaps={String(breakAtGaps ?? true)}
				/>
			);
		},
	};
});

const apiBaseUrl = "/mock/msp/public/count-aggregator";
const appId = "bicycleSensorTotal";
const startDate = new Date(2026, 5, 1);
const endDate = new Date(2026, 5, 2);

const config: CountAggregatorConfig = {
	apps: {
		[appId]: {
			id: appId,
			apiBaseUrl,
			stationType: "bicycleSensorTotal",
			defaultMetric: "sum",
			defaultResolution: "daily",
		},
	},
	links: {
		calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
		eventUrl: (dateYmd, eventId) => `/calendar/${dateYmd}/${eventId}`,
	},
};

const stationsById = new Map<number, Station>([
	[
		150,
		{
			id: 150,
			typeName: "bicycleSensorTotal",
			status: null,
			label: "Example Counter A",
			originId: "138969",
		},
	],
]);

function createData(values: StationValue[]): AggregatedValuesData {
	return {
		stationsById: new Map([
			[
				150,
				{
					stationId: 150,
					values,
					valuesByMetric: {sum: values},
				},
			],
		]),
	};
}

function renderResultStep(
	props: Partial<Parameters<typeof ResultStep>[0]> = {},
	configOverride: Partial<CountAggregatorConfig> = {},
) {
	const defaultProps: Parameters<typeof ResultStep>[0] = {
		appId,
		selectedStationIds: [150],
		startDate,
		endDate,
		data: createData([{date: startDate, value: 12}]),
		stationsById,
		resolution: "daily",
		showExport: true,
	};

	return render(
		<CountAggregatorProvider config={{...config, ...configOverride}}>
			<ResultStep {...defaultProps} {...props} />
		</CountAggregatorProvider>,
	);
}

describe("ResultStep", () => {
	afterEach(() => {
		cleanup();
	});

	it("shows validation messages and disables CSV when the selection is invalid", () => {
		renderResultStep({
			selectedStationIds: [],
			startDate: endDate,
			endDate: startDate,
		});

		expect(screen.getByText(/Keine Messstellen ausgewählt/)).toBeTruthy();
		expect(
			screen.getByText(/Das Enddatum liegt vor dem Startdatum/),
		).toBeTruthy();
		expect(
			screen.getByText(
				"CSV-Export ist erst verfügbar, wenn die Auswahl gültig ist.",
			),
		).toBeTruthy();
		expect(screen.queryByRole("link", {name: /csv/i})).toBeNull();
	});

	it.each([
		["raw", "false"],
		["daily", "true"],
	] as const)(
		"sets gap breaks for %s values to %s",
		(valuesMode, expected) => {
			renderResultStep({valuesMode});

			expect(
				screen
					.getByTestId("time-series-chart")
					.getAttribute("data-break-at-gaps"),
			).toBe(expected);
		},
	);

	it("builds a raw-values CSV href in Rohwerte mode", () => {
		renderResultStep({
			valuesMode: "raw",
			showExport: true,
			onEditSelection: vi.fn(),
		});

		const link = screen.getByRole("link", {
			name: "Als CSV-Datei herunterladen",
		});

		expect(link.getAttribute("href")).toBe(
			"/mock/msp/public/count-aggregator/bicycleSensorTotal/raw-values?stationIds=150&from=2026-06-01&to=2026-06-02&limit=500&order=asc&format=csv",
		);
		expect(screen.getByText(/Rohwerte/)).toBeTruthy();
	});

	it("builds a CSV href when the selection is valid", () => {
		renderResultStep();

		const link = screen.getByRole("link", {
			name: "Als CSV-Datei herunterladen",
		});

		expect(link.getAttribute("href")).toBe(
			"/mock/msp/public/count-aggregator/bicycleSensorTotal/values/2026-06-01/2026-06-02/daily?stationIds=150&format=csv&metrics=sum",
		);
		expect(screen.getByTestId("time-series-chart")).toBeTruthy();
	});

	it("renders built-in English labels when locale is en", () => {
		renderResultStep({}, {locale: "en"});

		expect(
			screen.getByRole("link", {name: "Download as CSV file"}),
		).toBeTruthy();
		expect(screen.getAllByText("Chart").length).toBeGreaterThan(0);
	});

	it("shows truncation copy with export guidance when chart data is capped", () => {
		const values = Array.from({length: 5001}, (_, index) => ({
			date: new Date(2026, 5, 1 + index),
			value: index,
		}));

		renderResultStep({data: createData(values), showExport: true});

		expect(
			screen.getByText(/Die Diagrammdarstellung wurde auf 5\.000/),
		).toBeTruthy();
		expect(
			screen.getByText(/Bitte nutzen Sie den Download-Link/),
		).toBeTruthy();
	});

	it("sums up and lists all values of a chart that is capped", () => {
		const values = Array.from({length: 5001}, (_, index) => ({
			date: new Date(Date.UTC(2026, 5, 1, index)),
			value: index,
		}));
		renderResultStep(
			{data: createData(values), resolution: "hourly"},
			{locale: "en"},
		);

		expect(
			screen.getByText(
				/^Example Counter A: 12,502,500 in total from 5,001 values, highest value 5,000 /,
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", {name: "Show as table"}));
		expect(screen.getByText("Rows 1 to 500 of 5,001")).toBeTruthy();
	});

	it("shows station time in the summary and the table", () => {
		renderResultStep(
			{
				data: createData([
					{date: new Date(Date.UTC(2026, 2, 29, 1)), value: 4},
					{date: new Date(Date.UTC(2026, 2, 29, 3)), value: 9},
				]),
				resolution: "hourly",
			},
			{locale: "en"},
		);

		expect(
			screen.getByText(
				/highest value 9 \(Sunday, 03\/29\/2026, 3 AM\), lowest value 4 \(Sunday, 03\/29\/2026, 1 AM\)/,
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", {name: "Show as table"}));
		expect(
			screen
				.getAllByRole("rowheader", {name: /Sunday/})
				.map(({textContent}) => textContent),
		).toEqual(["Sunday, 03/29/2026, 1 AM", "Sunday, 03/29/2026, 3 AM"]);
	});

	it("does not add up raw values and names their column", () => {
		renderResultStep(
			{
				valuesMode: "raw",
				data: createData([
					{date: new Date(Date.UTC(2026, 5, 1, 8, 0)), value: 12},
					{date: new Date(Date.UTC(2026, 5, 1, 8, 5)), value: 30},
				]),
			},
			{locale: "en"},
		);

		expect(
			screen.getByText(
				"Example Counter A: 2 values, highest value 30 (Monday, 06/01/2026, 8:05 AM), lowest value 12 (Monday, 06/01/2026, 8:00 AM).",
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", {name: "Show as table"}));
		expect(
			screen.getByRole("columnheader", {name: "Raw values"}),
		).toBeTruthy();
	});

	it("leaves out the summary and the table when their features are off", () => {
		renderResultStep(
			{},
			{
				locale: "en",
				apps: {
					[appId]: {
						...config.apps[appId]!,
						features: {chartSummary: false, chartTable: false},
					},
				},
			},
		);

		expect(screen.getByTestId("time-series-chart")).toBeTruthy();
		expect(screen.queryByText(/^Example Counter A:/)).toBeNull();
		expect(
			screen.queryByRole("button", {name: "Show as table"}),
		).toBeNull();
	});

	it("renders an accessible loading status instead of a blank chart while fetching", () => {
		renderResultStep(
			{data: undefined, isLoading: true, isError: false},
			{locale: "en"},
		);

		const status = screen.getByRole("status");
		expect(status.textContent).toContain("Loading measurements");
		expect(screen.queryByTestId("time-series-chart")).toBeNull();
	});

	it("renders an accessible error alert when loading measurements fails without cached data", () => {
		renderResultStep(
			{
				data: undefined,
				isLoading: false,
				isError: true,
				showChartTypeSelect: true,
				onChartTypeChange: vi.fn(),
			},
			{locale: "en"},
		);

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("Measurements could not be loaded");
		expect(screen.queryByTestId("time-series-chart")).toBeNull();
		expect(screen.queryByLabelText(/Chart type:/)).toBeNull();
	});

	it("preserves the rendered chart and controls with a warning banner when a background refresh fails", () => {
		renderResultStep(
			{
				data: createData([{date: startDate, value: 12}]),
				isLoading: false,
				isError: true,
				showChartTypeSelect: true,
				onChartTypeChange: vi.fn(),
			},
			{locale: "en"},
		);

		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("Measurements could not be loaded");
		expect(screen.getByTestId("time-series-chart")).toBeTruthy();
		expect(screen.getByLabelText(/Chart type:/)).toBeTruthy();
	});

	it("aligns ChartTypeSelect options with the default line chart type and uses unique IDs", () => {
		const onChange = vi.fn();

		render(
			<CountAggregatorProvider config={{...config, locale: "en"}}>
				<ChartTypeSelect chartType="line" onChange={onChange} />
				<ChartTypeSelect chartType="area" onChange={onChange} />
			</CountAggregatorProvider>,
		);

		const selects =
			screen.getAllByLabelText<HTMLSelectElement>(/Chart type:/);
		expect(selects).toHaveLength(2);
		expect(selects[0]!.value).toBe("line");
		expect(selects[1]!.value).toBe("area");
		expect(selects[0]!.id).not.toBe("");
		expect(selects[0]!.id).not.toBe(selects[1]!.id);

		const options = Array.from(selects[0]!.options).map(
			(option) => option.value,
		);
		expect(options).toEqual(["line", "area", "column"]);

		fireEvent.change(selects[0]!, {target: {value: "column"}});
		expect(onChange).toHaveBeenCalledWith("column");
	});
});
