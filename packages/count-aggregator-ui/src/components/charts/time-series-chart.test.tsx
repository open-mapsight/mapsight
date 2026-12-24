import {type ReactElement, cloneElement, createElement} from "react";

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type * as Recharts from "recharts";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import type {
	AggregatedValuesData,
	CountAggregatorConfig,
	StationValue,
} from "../../types/index.js";
import {TimeSeriesChart, prepareChartValues} from "./time-series-chart.js";

function createValues(count: number): StationValue[] {
	return Array.from({length: count}, (_, index) => ({
		date: new Date(2024, 0, 1 + index),
		value: index,
	}));
}

const config: CountAggregatorConfig = {
	apps: {
		bicycleSensorTotal: {
			id: "bicycleSensorTotal",
			apiBaseUrl: "/mock",
			stationType: "bicycleSensorTotal",
			defaultMetric: "sum",
			displayPrecision: 0,
			valueUnit: null,
		},
		waterLevelSurface: {
			id: "waterLevelSurface",
			apiBaseUrl: "/mock",
			stationType: "waterLevelSurface",
			defaultMetric: "mean",
			displayPrecision: 2,
			valueUnit: "mNN",
		},
	},
	links: {
		calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
		eventUrl: (dateYmd, eventId) => `/calendar/${dateYmd}/${eventId}`,
	},
};

describe("prepareChartValues", () => {
	it("limits values to the data cap for one station", () => {
		const data: AggregatedValuesData = {
			stationsById: new Map([
				[
					1,
					{
						stationId: 1,
						values: createValues(6000),
						valuesByMetric: {sum: createValues(6000)},
					},
				],
			]),
		};

		const {tooMuchData, chartSeries} = prepareChartValues(
			[1],
			data,
			["sum"],
			"sum",
		);

		expect(tooMuchData).toBe(true);
		expect(chartSeries?.[0]?.values).toHaveLength(5000);
	});

	it("splits the data cap across selected stations", () => {
		const data: AggregatedValuesData = {
			stationsById: new Map([
				[
					1,
					{
						stationId: 1,
						values: createValues(3000),
						valuesByMetric: {sum: createValues(3000)},
					},
				],
				[
					2,
					{
						stationId: 2,
						values: createValues(3000),
						valuesByMetric: {sum: createValues(3000)},
					},
				],
			]),
		};

		const {tooMuchData, chartSeries} = prepareChartValues(
			[1, 2],
			data,
			["sum"],
			"sum",
		);

		expect(tooMuchData).toBe(true);
		expect(
			chartSeries?.find((entry) => entry.stationId === 1)?.values,
		).toHaveLength(2500);
		expect(
			chartSeries?.find((entry) => entry.stationId === 2)?.values,
		).toHaveLength(2500);
	});

	it("returns no values when data is absent", () => {
		const {tooMuchData, chartSeries} = prepareChartValues(
			[1],
			undefined,
			["sum"],
			"sum",
		);

		expect(tooMuchData).toBe(false);
		expect(chartSeries).toBeUndefined();
	});
});

describe("TimeSeriesChart", () => {
	it("shows an empty state after data loaded without measurements", () => {
		render(
			<CountAggregatorProvider config={config}>
				{createElement(TimeSeriesChart, {
					appId: "bicycleSensorTotal",
					type: "column",
					selectedStationIds: [1],
					selectedMetrics: ["sum"],
					chartSeries: [
						{
							key: "station_1_sum",
							stationId: 1,
							metric: "sum",
							values: [],
						},
					],
					resolution: "daily",
					startDate: new Date(2026, 5, 1),
					endDate: new Date(2026, 5, 2),
					stationsById: new Map(),
					emptyMessage:
						"Für die aktuelle Auswahl sind keine Messwerte verfügbar.",
				})}
			</CountAggregatorProvider>,
		);

		expect(screen.getByRole("status")).toBeTruthy();
		expect(screen.getByText(/keine messwerte verfügbar/i)).toBeTruthy();
	});
});

// Give Recharts dimensions in jsdom; keep its chart, axes and tooltip rendering real.
vi.mock("recharts", async (importOriginal) => {
	const recharts = await importOriginal<typeof Recharts>();
	return {
		...recharts,
		ResponsiveContainer: ({
			children,
		}: {
			children: ReactElement<{width: number; height: number}>;
		}) => cloneElement(children, {width: 640, height: 320}),
	};
});

afterEach(cleanup);

function renderComparison(
	options: {
		compact?: boolean;
		single?: boolean;
		originIds?: string[];
		type?: "line" | "area" | "column";
		breakAtGaps?: boolean;
		dateFields?: "local" | "utc";
	} = {},
) {
	const dates = [0, 1, 4, 5].map((hour) => new Date(2026, 0, 1, hour));
	const ids = options.single ? [1] : [1, 2];
	const stationMap = new Map(
		ids.map((id) => [
			id,
			{
				id,
				label: `Station ${id} with a long label`,
				originId: options.originIds?.[id - 1] ?? `sensor-${id}`,
				typeName: "Level",
				status: null,
			},
		]),
	);
	const comparisonConfig: CountAggregatorConfig = {
		...config,
		locale: "en",
		apps: {
			...config.apps,
			waterLevelSurface: {
				...config.apps.waterLevelSurface!,
				...(options.compact
					? {comparisonTooltip: "compact" as const}
					: {}),
			},
		},
	};
	return render(
		<CountAggregatorProvider config={comparisonConfig}>
			<TimeSeriesChart
				appId="waterLevelSurface"
				type={options.type ?? "line"}
				selectedStationIds={ids}
				selectedMetrics={["mean"]}
				chartSeries={ids.map((id) => ({
					key: `station_${id}_mean`,
					stationId: id,
					metric: "mean",
					values: dates.map((date, i) => ({date, value: i})),
				}))}
				resolution="hourly"
				startDate={dates[0]!}
				endDate={new Date(2026, 0, 8)}
				stationsById={stationMap}
				breakAtGaps={options.breakAtGaps}
				dateFields={options.dateFields}
			/>
		</CountAggregatorProvider>,
	);
}

describe("comparison chart rendering", () => {
	it("keeps browser-local tick labels by default for standalone charts", () => {
		const labels = (dateFields?: "local" | "utc") => {
			const {container, unmount} = renderComparison({dateFields});
			const ticks = Array.from(
				container.querySelectorAll(
					".recharts-xAxis-tick-labels .recharts-text",
				),
				(tick) => tick.textContent,
			);
			unmount();
			return ticks;
		};
		const local = labels("local");
		expect(local.length).toBeGreaterThan(0);
		expect(labels()).toEqual(local);
		if (new Date(2026, 0, 1).getTimezoneOffset() !== 0)
			expect(labels("utc")).not.toEqual(local);
	});

	it.each([false, true])(
		"uses the configured tooltip labels (compact: %s)",
		async (compact) => {
			renderComparison({compact});
			fireEvent.keyDown(screen.getByRole("application"), {
				key: "ArrowRight",
			});
			expect(
				await screen.findByText(
					compact
						? "sensor-1 · Average"
						: "Station 1 with a long label",
				),
			).toBeTruthy();
			expect(
				screen.getByText(
					compact
						? "sensor-2 · Average"
						: "Station 2 with a long label",
				),
			).toBeTruthy();
		},
	);

	it("keeps full labels for a single series even when compact mode is configured", async () => {
		renderComparison({compact: true, single: true});
		fireEvent.keyDown(screen.getByRole("application"), {key: "ArrowRight"});
		expect(
			await screen.findByText("Station 1 with a long label"),
		).toBeTruthy();
	});

	it.each([
		["shared", "shared"],
		["#2", "#1"],
		["a".repeat(30), "b".repeat(30)],
	])(
		"falls back to station ids when origin ids are ambiguous or long",
		async (...originIds) => {
			renderComparison({compact: true, originIds});
			fireEvent.keyDown(screen.getByRole("application"), {
				key: "ArrowRight",
			});
			expect(await screen.findByText("#1 · Average")).toBeTruthy();
			expect(screen.getByText("#2 · Average")).toBeTruthy();
		},
	);

	it.each(["line", "area"] as const)(
		"breaks %s paths at gaps and includes dates on hourly ticks",
		(type) => {
			const {container} = renderComparison({type});
			const paths = container.querySelectorAll(`.recharts-${type}-curve`);
			expect(paths).toHaveLength(2);
			for (const path of paths)
				expect(path.getAttribute("d")?.match(/M/g)).toHaveLength(2);
			const ticks = container.querySelectorAll(
				".recharts-xAxis-tick-labels .recharts-text",
			);
			expect(ticks.length).toBeGreaterThan(0);
			expect(ticks[0]?.textContent).toMatch(/Jan|01/);
		},
	);

	it("connects irregular measurements when gap breaks are disabled", () => {
		const {container} = renderComparison({breakAtGaps: false});
		const paths = container.querySelectorAll(".recharts-line-curve");
		expect(paths).toHaveLength(2);
		for (const path of paths)
			expect(path.getAttribute("d")?.match(/M/g)).toHaveLength(1);
	});
});

describe("accessible chart", () => {
	beforeEach(() => {
		document.documentElement.lang = "en";
	});
	afterEach(() => {
		document.documentElement.removeAttribute("lang");
	});

	const at = (hour: number, day = 1) =>
		new Date(Date.UTC(2026, 0, day, hour));

	function renderChart({
		locale = "en",
		translations,
		values = [
			[
				[0, 1.5],
				[1, 2],
			],
			[
				[0, 3],
				[1, 4],
			],
		],
		...props
	}: Pick<CountAggregatorConfig, "locale" | "translations"> & {
		/** Hour and value of each measurement, by station. */
		values?: Array<Array<[hour: number, value: number]>>;
	} & Partial<Parameters<typeof TimeSeriesChart>[0]> = {}) {
		const ids = values.map((_, index) => index + 1);

		return render(
			<CountAggregatorProvider config={{...config, locale, translations}}>
				<TimeSeriesChart
					appId="waterLevelSurface"
					type="line"
					selectedStationIds={ids}
					selectedMetrics={["mean"]}
					chartSeries={ids.map((id, index) => ({
						key: `station_${id}_mean`,
						stationId: id,
						metric: "mean",
						values: values[index]!.map(([hour, value]) => ({
							date: at(hour),
							value,
						})),
					}))}
					resolution="hourly"
					startDate={at(0)}
					endDate={at(23, 2)}
					stationsById={
						new Map(
							ids.map((id) => [
								id,
								{
									id,
									label: `Gauge ${id}`,
									originId: `sensor-${id}`,
									typeName: "Level",
									status: null,
								},
							]),
						)
					}
					dateFields="utc"
					{...props}
				/>
			</CountAggregatorProvider>,
		);
	}

	const press = (key: string) =>
		fireEvent.keyDown(screen.getByRole("application"), {key});
	const focusChart = () => act(() => screen.getByRole("application").focus());
	const announced = (container: HTMLElement) =>
		container.querySelector("[aria-live='polite']")?.textContent;

	it("names the stations, the metric and the period", () => {
		renderChart();
		const chart = screen.getByRole("application", {
			name: "Chart: Gauge 1, Gauge 2; Average; January 1, 2026 to January 2, 2026",
		});

		expect(chart.querySelector(":scope > desc")?.textContent).toBe(
			"Use the left and right arrow keys to move from value to value.",
		);
	});

	it("names raw values as such and uses overridden texts", () => {
		renderChart({
			rawValues: true,
			translations: {"chart.name": "Levels – {subject}"},
		});

		expect(
			screen.getByRole("application", {
				name: /^Levels – Gauge 1, Gauge 2; Raw values; January 1/,
			}),
		).toBeTruthy();
	});

	it("announces date, series and value once per key press", async () => {
		const {container} = renderChart();
		const texts: Array<string | null> = [];
		const region = container.querySelector("[aria-live='polite']")!;
		const observer = new MutationObserver(() =>
			texts.push(region.textContent),
		);
		observer.observe(region, {childList: true, subtree: true});

		expect(region.textContent).toBe("");
		focusChart();
		await waitFor(() => expect(texts).toHaveLength(1));
		press("ArrowRight");
		await waitFor(() => expect(texts).toHaveLength(2));
		press("ArrowLeft");
		await waitFor(() => expect(texts).toHaveLength(3));
		observer.disconnect();

		const first =
			"Thursday, 01/01/2026, 12 AM. Gauge 1: 1.50 mNN; Gauge 2: 3.00 mNN";
		expect(texts).toEqual([
			first,
			"Thursday, 01/01/2026, 1 AM. Gauge 1: 2.00 mNN; Gauge 2: 4.00 mNN",
			first,
		]);
	});

	it("says which station has no value, and names an empty time once", async () => {
		const {container} = renderChart({
			values: [
				[
					[0, 1],
					[1, 2],
					[4, 5],
				],
				[
					[0, 3],
					[4, 6],
				],
			],
		});

		focusChart();
		press("ArrowRight");
		await waitFor(() =>
			expect(announced(container)).toBe(
				"Thursday, 01/01/2026, 1 AM. Gauge 1: 2.00 mNN; Gauge 2: no value",
			),
		);
		press("ArrowRight");
		await waitFor(() =>
			expect(announced(container)).toMatch(/^[^.]+\. no value$/),
		);
	});

	it("does not announce the value under the pointer", async () => {
		const {container} = renderChart();
		const chart = screen.getByRole("application");

		focusChart();
		await waitFor(() => expect(announced(container)).not.toBe(""));
		fireEvent.pointerMove(chart, {clientX: 300, clientY: 100});
		await waitFor(() => expect(announced(container)).toBe(""));
	});

	it("falls silent when the focus leaves the chart", async () => {
		const {container} = renderChart();

		focusChart();
		await waitFor(() => expect(announced(container)).not.toBe(""));
		act(() => screen.getByRole("application").blur());
		await waitFor(() => expect(announced(container)).toBe(""));
	});
});
