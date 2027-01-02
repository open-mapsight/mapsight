import {renderToString} from "react-dom/server";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import type {
	BucketMetric,
	ChartSeries,
	CountAggregatorConfig,
	TimeSeriesTextProps,
} from "../../types/index.js";
import {TimeSeriesSummary} from "./time-series-summary.js";

const config: CountAggregatorConfig = {
	locale: "en",
	apps: {
		counter: {
			id: "counter",
			apiBaseUrl: "/mock",
			stationType: "bicycleSensorTotal",
			defaultMetric: "sum",
		},
	},
	links: {
		calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
		eventUrl: (dateYmd, eventId) => `/calendar/${dateYmd}/${eventId}`,
	},
};

const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour));

function series(
	stationId: number,
	values: Array<[hour: number, value: number]>,
	metric: BucketMetric = "sum",
): ChartSeries {
	return {
		key: `station_${stationId}_${metric}`,
		stationId,
		metric,
		values: values.map(([hour, value]) => ({date: at(hour), value})),
	};
}

function createSummary(
	chartSeries: ChartSeries[] | undefined,
	props: Partial<TimeSeriesTextProps> = {},
	configOverride: Partial<CountAggregatorConfig> = {},
) {
	const ids = [...new Set(chartSeries?.map(({stationId}) => stationId))];
	const stationIds = props.selectedStationIds ?? ids;

	return (
		<CountAggregatorProvider config={{...config, ...configOverride}}>
			<TimeSeriesSummary
				appId="counter"
				selectedStationIds={stationIds}
				selectedMetrics={["sum"]}
				chartSeries={chartSeries}
				resolution="hourly"
				startDate={at(0)}
				endDate={at(23)}
				stationsById={
					new Map(
						stationIds.map((id) => [
							id,
							{
								id,
								label: `Counter ${id}`,
								originId: `sensor-${id}`,
								typeName: "bicycleSensorTotal",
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

const renderSummary = (...parameters: Parameters<typeof createSummary>) =>
	render(createSummary(...parameters));

/** The only sentence, below the period. */
const sentence = (container: HTMLElement) =>
	container.querySelector("p:last-child")?.textContent;

const sentences = () =>
	screen.getAllByRole("listitem").map(({textContent}) => textContent);

describe("TimeSeriesSummary", () => {
	afterEach(() => {
		cleanup();
		document.documentElement.removeAttribute("lang");
	});

	it("sums up one series in a sentence", () => {
		const {container} = renderSummary([
			series(1, [
				[8, 1200],
				[9, 1604],
				[10, 90],
			]),
		]);

		expect(sentence(container)).toBe(
			"Counter 1: 2,894 in total from 3 values, highest value 1,604 (Thursday, 01/01/2026, 9 AM), lowest value 90 (Thursday, 01/01/2026, 10 AM).",
		);
	});

	it("uses the German texts and overrides", () => {
		const values = series(1, [
			[8, 1],
			[9, 2],
		]);
		const {container, unmount} = renderSummary(
			[values],
			{},
			{locale: "de"},
		);
		expect(sentence(container)).toMatch(
			/^Counter 1: insgesamt 3 aus 2 Werten, höchster Wert 2 \(.+\), niedrigster Wert 1 \(.+\)\.$/,
		);
		unmount();

		expect(
			sentence(
				renderSummary(
					[values],
					{},
					{translations: {"summary.total": "{series} = {total}"}},
				).container,
			),
		).toBe("Counter 1 = 3");
	});

	it.each([
		[
			"en",
			"de",
			"2,804 in total from 2 values, highest value 1,604 (Thurs",
		],
		["de", "en", "insgesamt 2.804 aus 2 Werten, höchster Wert 1.604 (Donn"],
	] as const)(
		"renders locale %s on the server as it does on a page in %s",
		(locale, lang, expected) => {
			const summary = createSummary(
				[
					series(1, [
						[8, 1200],
						[9, 1604],
					]),
				],
				{},
				{locale},
			);
			// No `lang` gives the same fallback as no document.
			const html = renderToString(summary);
			document.documentElement.lang = lang;
			const container = document.createElement("div");
			container.innerHTML = html;
			const onRecoverableError = vi.fn();

			render(summary, {container, hydrate: true, onRecoverableError});
			expect(html).toContain(expected);
			expect(container.innerHTML).toBe(html);
			expect(onRecoverableError).not.toHaveBeenCalled();
		},
	);

	it("says how often an extreme occurs", () => {
		const {container} = renderSummary([
			series(1, [
				[0, 0],
				[1, 0],
				[2, 5],
			]),
		]);

		expect(sentence(container)).toContain(
			"lowest value 0 (2 times, first Thursday, 01/01/2026, 12 AM)",
		);
	});

	it("does not call a single value the highest and the lowest", () => {
		const {container} = renderSummary([series(1, [[8, 12]])]);

		expect(sentence(container)).toBe(
			"Counter 1: one value, 12 (Thursday, 01/01/2026, 8 AM).",
		);
	});

	it("adds up sums only, not averages or readings", () => {
		const values: Array<[number, number]> = [
			[0, 10],
			[1, 20],
		];
		const {container, unmount} = renderSummary(
			[series(1, values, "mean")],
			{selectedMetrics: ["mean"]},
		);
		expect(sentence(container)).toMatch(/^Counter 1: 2 values, highest/);
		unmount();

		expect(
			sentence(
				renderSummary([series(1, values)], {rawValues: true}).container,
			),
		).toMatch(/^Counter 1: 2 values, highest/);
	});

	it("does not miss a metric of raw values", () => {
		const {container} = renderSummary([series(1, [[8, 12]], "min")], {
			rawValues: true,
			selectedMetrics: ["min", "max"],
		});

		expect(sentence(container)).toBe(
			"Counter 1: one value, 12 (Thursday, 01/01/2026, 8:00 AM).",
		);
	});

	it("names the period of all values once", () => {
		const values: Array<[number, number]> = [
			[0, 5],
			[24, 1],
			[48, 9],
			[24 * 180, 5],
		];
		renderSummary([series(1, values), series(2, values)]);

		expect(
			screen.getAllByText("January 1, 2026 to June 30, 2026"),
		).toHaveLength(1);
	});

	it("has a sentence per station and names those without measurements", () => {
		renderSummary(
			[
				series(1, [[0, 1]]),
				series(2, [
					[0, 2],
					[1, 3],
				]),
			],
			{selectedStationIds: [1, 2, 3]},
		);

		expect(sentences()).toEqual([
			expect.stringMatching(/^Counter 1: one value/),
			expect.stringMatching(/^Counter 2: 5 in total/),
			"Counter 3: no measurements.",
		]);
	});

	it("names a metric without measurements", () => {
		renderSummary([series(1, [[0, 1]], "min")], {
			selectedMetrics: ["min", "max"],
		});

		expect(sentences()).toEqual([
			expect.stringMatching(/^Counter 1 \(Minimum\): one value/),
			"Counter 1 (Maximum): no measurements.",
		]);
	});

	it("shows further sentences on request", () => {
		renderSummary(
			Array.from({length: 8}, (_, index) =>
				series(index + 1, [[0, index]]),
			),
		);
		const button = screen.getByRole("button", {
			name: "Show all 8 summaries",
			expanded: false,
		});
		expect(sentences()).toHaveLength(6);

		fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("true");
		expect(sentences()).toHaveLength(8);
	});

	it.each([[undefined], [[]], [[series(1, [])]]])(
		"renders nothing without measurements (%#)",
		(chartSeries) => {
			expect(renderSummary(chartSeries).container.textContent).toBe("");
		},
	);
});
