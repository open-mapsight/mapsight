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
import {afterEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import type {
	AggregatedValuesData,
	ChartSeries,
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
	afterEach(() => {
		document.documentElement.removeAttribute("lang");
	});

	const at = (hour: number, day = 1) =>
		new Date(Date.UTC(2026, 0, day, hour));

	function createSeries(
		...stations: Array<Array<[hour: number, value: number]>>
	): ChartSeries[] {
		return stations.map((values, index) => ({
			key: `station_${index + 1}_mean`,
			stationId: index + 1,
			metric: "mean",
			values: values.map(([hour, value]) => ({date: at(hour), value})),
		}));
	}

	function createChart({
		configOverride,
		chartSeries = createSeries(
			[
				[0, 1.5],
				[1, 2],
			],
			[
				[0, 3],
				[1, 4],
			],
		),
		...props
	}: {configOverride?: Partial<CountAggregatorConfig>} & Partial<
		Parameters<typeof TimeSeriesChart>[0]
	> = {}) {
		const ids = [...new Set(chartSeries.map(({stationId}) => stationId))];

		return (
			<CountAggregatorProvider
				config={{...config, locale: "en", ...configOverride}}
			>
				<TimeSeriesChart
					appId="waterLevelSurface"
					type="line"
					selectedStationIds={ids}
					selectedMetrics={["mean"]}
					chartSeries={chartSeries}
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
			</CountAggregatorProvider>
		);
	}

	const renderChart = (...parameters: Parameters<typeof createChart>) =>
		render(createChart(...parameters));
	const getChart = () => screen.getByRole("application");
	const press = (key: string, modifier = {}) =>
		fireEvent.keyDown(getChart(), {key, ...modifier});
	const focusChart = () => act(() => getChart().focus());
	const getRegion = () => document.querySelector("[aria-live='polite']")!;
	const expectAnnouncement = (text: string | RegExp) =>
		waitFor(() => expect(getRegion().textContent).toMatch(text));
	/** Texts of the live region from now on. */
	const recordAnnouncements = () => {
		const texts: Array<string | null> = [];
		const region = getRegion();
		new MutationObserver(() => texts.push(region.textContent)).observe(
			region,
			{childList: true, subtree: true},
		);
		return texts;
	};
	const getWrapper = () => getChart().closest(".recharts-wrapper")!;
	/** Moves the pointer to the plot area and waits for the tooltip. */
	const hoverChart = async () => {
		const wrapper = getWrapper();
		// The last value: the plot area ends at 640 px minus the right margin.
		fireEvent.pointerMove(wrapper, {clientX: 600, clientY: 100});
		fireEvent.mouseMove(wrapper, {clientX: 600, clientY: 100});
		await waitFor(() => expect(getTooltip()).toContain(", 1 AM"));
	};
	const getTooltip = () =>
		document.querySelector(".recharts-tooltip-wrapper")?.textContent;

	it("names the stations, the metric and the period of the values", () => {
		renderChart({
			chartSeries: createSeries(
				[
					[0, 1],
					[30, 2],
				],
				[[1, 3]],
			),
			endDate: at(0, 9),
		});
		const chart = screen.getByRole("application", {
			name: "Chart: Gauge 1, Gauge 2; Average; January 1, 2026 to January 2, 2026",
		});

		expect(chart.querySelector(":scope > desc")?.textContent).toBe(
			"Use the left and right arrow keys to move from value to value.",
		);
	});

	it("uses overridden texts", () => {
		renderChart({
			configOverride: {
				translations: {"chart.name": "Levels – {subject}"},
			},
		});

		expect(
			screen.getByRole("application", {
				name: /^Levels – Gauge 1, Gauge 2; Average; January 1/,
			}),
		).toBeTruthy();
	});

	it.each([undefined, ["mean"]] as const)(
		"never names a metric for raw values (selected metrics: %s)",
		async (selectedMetrics) => {
			renderChart({
				rawValues: true,
				resolution: "5min",
				breakAtGaps: false,
				selectedMetrics,
				configOverride: {
					apps: {
						waterLevelSurface: {
							...config.apps.waterLevelSurface!,
							comparisonTooltip: "compact",
						},
					},
				},
			});
			focusChart();

			await expectAnnouncement(
				/^Thursday, 01\/01\/2026, 12:00 AM\. Gauge 1: 1\.50 mNN; Gauge 2: 3\.00 mNN$/,
			);
			expect(getTooltip()).toContain("sensor-1 · Raw values");
			expect(getChart().getAttribute("aria-label")).toContain(
				"; Raw values; ",
			);
		},
	);

	it("announces date, series and value once per key press", async () => {
		renderChart();
		const texts = recordAnnouncements();

		expect(getRegion().textContent).toBe("");
		focusChart();
		await waitFor(() => expect(texts).toHaveLength(1));
		press("ArrowRight");
		await waitFor(() => expect(texts).toHaveLength(2));
		press("ArrowLeft");
		await waitFor(() => expect(texts).toHaveLength(3));

		const first =
			"Thursday, 01/01/2026, 12 AM. Gauge 1: 1.50 mNN; Gauge 2: 3.00 mNN";
		expect(texts).toEqual([
			first,
			"Thursday, 01/01/2026, 1 AM. Gauge 1: 2.00 mNN; Gauge 2: 4.00 mNN",
			first,
		]);
	});

	it("says which station has no value, and names an empty time once", async () => {
		renderChart({
			chartSeries: createSeries(
				[
					[0, 1],
					[1, 2],
					[4, 5],
				],
				[
					[0, 3],
					[4, 6],
				],
			),
		});

		focusChart();
		press("ArrowRight");
		await expectAnnouncement(
			/^Thursday, 01\/01\/2026, 1 AM\. Gauge 1: 2\.00 mNN; Gauge 2: no value$/,
		);
		press("ArrowRight");
		await expectAnnouncement(/^[^.]+\. no value$/);
	});

	it("announces measurements that a shortened chart does not draw", async () => {
		const values = Array.from({length: 2501}, (_, hour) => ({
			date: at(hour),
			value: hour,
		}));
		const last = values.at(-1)!;
		const {chartSeries} = prepareChartValues(
			[1, 2],
			{
				stationsById: new Map([
					[1, {stationId: 1, values, valuesByMetric: {mean: values}}],
					[
						2,
						{
							stationId: 2,
							values: [last],
							valuesByMetric: {mean: [last]},
						},
					],
				]),
			},
			["mean"],
			"mean",
		);
		expect(chartSeries?.[0]?.values).toHaveLength(2500);
		renderChart({chartSeries, endDate: last.date});

		// Starts with the last value.
		press("ArrowLeft");
		await expectAnnouncement(
			/Gauge 1: 2,500\.00 mNN; Gauge 2: 2,500\.00 mNN$/,
		);
	});

	it("announces one of two readings with the same time as a whole", async () => {
		const metric = (
			name: "min" | "max",
			...values: Array<[row: number, value: number]>
		): ChartSeries => ({
			key: `station_1_${name}`,
			stationId: 1,
			metric: name,
			values: values.map(([row, value]) => ({date: at(2), value, row})),
		});
		renderChart({
			selectedMetrics: ["min", "max"],
			chartSeries: [metric("min", [2, 1]), metric("max", [2, 5], [3, 7])],
		});

		focusChart();
		await expectAnnouncement(
			/2 AM\. Gauge 1 \(Minimum\): no value; Gauge 1 \(Maximum\): 7\.00 mNN$/,
		);
	});

	it("shows seconds for readings less than a minute apart", async () => {
		const readings = (...seconds: number[]): ChartSeries[] => [
			{
				key: "station_1_mean",
				stationId: 1,
				metric: "mean",
				values: seconds.map((second) => ({
					date: new Date(Date.UTC(2026, 0, 1, 0, 0, second)),
					value: 5,
				})),
			},
		];
		const raw = {
			rawValues: true,
			resolution: "5min",
			breakAtGaps: false,
		} as const;
		const {unmount} = renderChart({
			...raw,
			chartSeries: readings(1, 31),
		});
		focusChart();
		await expectAnnouncement(/12:00:01 AM\. Gauge 1: 5\.00 mNN$/);
		press("ArrowRight");
		await expectAnnouncement(/12:00:31 AM\. Gauge 1: 5\.00 mNN$/);
		expect(getTooltip()).toContain("12:00:31 AM");
		unmount();

		renderChart({...raw, chartSeries: readings(1, 301)});
		focusChart();
		await expectAnnouncement(/12:00 AM\. Gauge 1: 5\.00 mNN$/);
	});

	it("announces another value also if its text is the same", async () => {
		const chartSeries: ChartSeries[] = [
			{
				key: "station_1_mean",
				stationId: 1,
				metric: "mean",
				values: [0, 400, 800].map((millisecond) => ({
					date: new Date(at(0).getTime() + millisecond),
					value: 5,
				})),
			},
		];
		const props = {chartSeries, breakAtGaps: false};
		const {rerender} = renderChart(props);
		const texts = recordAnnouncements();

		focusChart();
		await waitFor(() => expect(texts).toHaveLength(1));
		press("ArrowRight");
		await waitFor(() => expect(texts).toHaveLength(2));
		press("ArrowRight");
		await waitFor(() => expect(texts).toHaveLength(3));
		expect(texts[1]).not.toBe(texts[0]);
		expect(texts[2]).not.toBe(texts[1]);
		expect(new Set(texts.map((text) => text?.trim())).size).toBe(1);

		// The same value again after a refresh is no news.
		rerender(createChart({...props, chartSeries: [...chartSeries]}));
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
		expect(texts).toHaveLength(3);
	});

	it("never announces the value under the pointer", async () => {
		renderChart();
		const texts = recordAnnouncements();
		const settle = () =>
			act(() => new Promise((resolve) => setTimeout(resolve, 50)));

		// The keyboard starts with the first value, not with the one under the pointer.
		await hoverChart();
		focusChart();
		await expectAnnouncement(/, 12 AM\. /);
		expect(getTooltip()).toContain(", 12 AM");

		await hoverChart();
		expect(getRegion().textContent).toBe("");
		for (const [key, modifier] of [
			["Shift"],
			["Tab"],
			["Escape"],
			["Enter"],
			["ArrowLeft", {altKey: true}],
			["ArrowLeft", {ctrlKey: true}],
			["ArrowLeft", {metaKey: true}],
		] as const) {
			press(key, modifier);
			await settle();
			expect(getTooltip()).toContain(", 1 AM");
		}
		expect(texts).toHaveLength(2);

		press("ArrowRight");
		await expectAnnouncement(/, 1 AM\. /);
		expect(texts).toHaveLength(3);
	});

	it("lets the arrow keys continue after a tap", async () => {
		renderChart();
		const texts = recordAnnouncements();

		fireEvent.mouseMove(getWrapper(), {clientX: 600, clientY: 100});
		fireEvent(
			getChart(),
			new PointerEvent("click", {bubbles: true, pointerType: "touch"}),
		);
		await waitFor(() => expect(getTooltip()).toContain(", 1 AM"));
		focusChart();
		await expectAnnouncement(/, 12 AM\. /);
		press("ArrowRight");
		await expectAnnouncement(/, 1 AM\. /);
		expect(texts).toHaveLength(2);
	});

	it("falls silent when the chart moves under the pointer", async () => {
		renderChart();

		focusChart();
		await expectAnnouncement(/, 12 AM\. /);
		fireEvent.mouseOver(getChart(), {relatedTarget: document.body});
		expect(getRegion().textContent).toBe("");
	});

	it("falls silent when the focus leaves the chart", async () => {
		renderChart();

		focusChart();
		await expectAnnouncement(/, 12 AM\. /);
		act(() => getChart().blur());
		await waitFor(() => expect(getRegion().textContent).toBe(""));
	});

	it.each([
		["en", "de", "1,600", "Thursday, 01/01/2026, 12 AM", "Jan 1"],
		["de", "en", "1.600", "Donnerstag, 01.01.2026, 00 Uhr", "1. Jan"],
		[undefined, "en-GB", "1,600", "Thursday, 01/01/2026, 00", "1 Jan"],
		[undefined, "", "1.600", "Donnerstag, 01.01.2026, 00 Uhr", "1. Jan"],
	] as const)(
		'formats dates and numbers for locale %s on a page in "%s"',
		async (locale, lang, value, time, day) => {
			document.documentElement.lang = lang;
			const {container} = renderChart({
				configOverride: {locale},
				chartSeries: createSeries([
					[0, 1600],
					[1, 1600],
				]),
			});
			const ticks = (axis: "x" | "y") =>
				Array.from(
					container.querySelectorAll(
						`.recharts-${axis}Axis-tick-labels .recharts-text`,
					),
					({textContent}) => textContent,
				);

			focusChart();
			await waitFor(() =>
				expect(getRegion().textContent).toContain(
					`${time}. Gauge 1: ${value}`,
				),
			);
			expect(getTooltip()).toContain(time);
			expect(getTooltip()).toContain(value);
			expect(ticks("x")[0]).toContain(day);
			expect(ticks("y")).toContain(value);
		},
	);
});
