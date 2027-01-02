import {describe, expect, it} from "vitest";

import type {ChartSeries} from "../types/index.js";
import {
	createSeriesLabels,
	describeSubject,
	formatPeriod,
	getTimeRange,
} from "./chart-text.js";
import {
	type CountAggregatorTranslate,
	type CountAggregatorTranslationKey,
	createTranslate,
} from "./i18n.js";

const en = createTranslate("en");
const de = createTranslate("de");
const utc = (month: number, day: number, hour = 0) =>
	new Date(Date.UTC(2026, month, day, hour));

describe("formatPeriod", () => {
	const options = {dateFields: "utc", locale: "en", t: en} as const;

	it("names the first and the last day in station time", () => {
		expect(
			formatPeriod(utc(5, 1), utc(5, 30, 23), {
				...options,
				resolution: "hourly",
			}),
		).toBe("June 1, 2026 to June 30, 2026");
		expect(
			formatPeriod(utc(5, 1), utc(5, 30, 23), {
				...options,
				locale: "de",
				t: de,
				resolution: "hourly",
			}),
		).toBe("1. Juni 2026 bis 30. Juni 2026");
	});

	it.each([
		["daily", "June 1, 2026"],
		["monthly", "June 2026"],
		["yearly", "2026"],
	] as const)(
		"names a period within one %s bucket once",
		(resolution, expected) => {
			expect(
				formatPeriod(utc(5, 1), utc(5, 1, 23), {
					...options,
					resolution,
				}),
			).toBe(expected);
		},
	);

	it("returns nothing for invalid dates", () => {
		expect(
			formatPeriod(new Date(Number.NaN), utc(5, 1), {
				...options,
				resolution: "daily",
			}),
		).toBeUndefined();
	});
});

describe("describeSubject", () => {
	it("joins stations, metrics and period", () => {
		expect(
			describeSubject({
				stationLabels: ["A", "B"],
				metricNames: ["Minimum", "Maximum"],
				period: "2026",
				locale: "en",
				t: en,
			}),
		).toBe("A, B; Minimum, Maximum; 2026");
	});

	it("counts the stations beyond the third", () => {
		const subject = {
			stationLabels: ["A", "B", "C", "D", "E"],
			period: undefined,
		};

		expect(describeSubject({...subject, locale: "en", t: en})).toBe(
			"A, B, C and 2 more",
		);
		expect(describeSubject({...subject, locale: "de", t: de})).toBe(
			"A, B, C und 2 weitere",
		);
	});
});

describe("getTimeRange", () => {
	const series = (stationId: number, ...seconds: number[]): ChartSeries => ({
		key: `station_${stationId}_sum`,
		stationId,
		metric: "sum",
		values: seconds.map((second) => ({
			date: new Date(Date.UTC(2026, 0, 1, 0, 0, second)),
			value: 1,
		})),
	});

	it("covers the values of all series in any order", () => {
		const range = getTimeRange([
			series(1, 600, 300, Number.NaN),
			series(2, 0, 900),
		]);

		expect(range.startDate.toISOString()).toBe("2026-01-01T00:00:00.000Z");
		expect(range.endDate.toISOString()).toBe("2026-01-01T00:15:00.000Z");
	});

	it.each([
		["readings minutes apart", [series(1, 1, 303, 599)], false],
		["the same times at two stations", [series(1, 1), series(2, 1)], false],
		["a repeated time", [series(1, 0, 900, 0, 900)], false],
		["readings half a minute apart", [series(1, 1, 31)], true],
		["stations half a minute apart", [series(1, 1), series(2, 31)], true],
	])("needs seconds for %s: %#", (_, input, expected) => {
		expect(getTimeRange(input).needsSeconds).toBe(expected);
	});

	it("has no valid dates without values", () => {
		expect(getTimeRange([]).startDate.getTime()).toBeNaN();
		expect(getTimeRange(undefined).endDate.getTime()).toBeNaN();
	});
});

describe("createSeriesLabels", () => {
	const chartSeries = [1, 2].map((stationId): ChartSeries => ({
		key: String(stationId),
		stationId,
		metric: "sum",
		values: [],
	}));

	it("names the metric only if there are several, also without a selection", () => {
		const labels = (input: ChartSeries[]) => {
			const {series} = createSeriesLabels({
				chartSeries: input,
				selectedMetrics: undefined,
				stationsById: undefined,
				metricName: (metric) => metric,
			});
			return input.map(series);
		};

		expect(labels(chartSeries)).toEqual(["1", "2"]);
		expect(
			labels([chartSeries[0]!, {...chartSeries[0]!, metric: "max"}]),
		).toEqual(["1 (sum)", "1 (max)"]);
	});
});

describe("CountAggregatorTranslate", () => {
	it("fits wherever a function of the key alone is expected", () => {
		const t = createTranslate("en");
		const keys: CountAggregatorTranslationKey[] = [
			"table.time",
			"chart.name",
		];
		const texts: string[] = keys.map(t);
		const translate: (key: CountAggregatorTranslationKey) => string = t;
		const parameters: Parameters<typeof t> = ["table.time"];
		const ownTranslate: CountAggregatorTranslate = (
			key: CountAggregatorTranslationKey,
		) => key;

		expect(texts).toEqual(["Time", "Chart: {subject}"]);
		expect(translate(...parameters)).toBe("Time");
		expect(ownTranslate("table.time")).toBe("table.time");
	});
});

describe("createTranslate", () => {
	it("prefers overrides and fills in placeholders", () => {
		const t = createTranslate("en", {"chart.period": "{end} ← {start}"});

		expect(t("chart.period", {start: "A", end: "B"})).toBe("B ← A");
		expect(t("chart.name", {subject: "$& {end}"})).toBe("Chart: $& {end}");
	});

	it("leaves unknown placeholders and texts without values alone", () => {
		const t = createTranslate("en", {"chart.name": "{unknown} {subject}"});

		expect(t("chart.name", {subject: "A"})).toBe("{unknown} A");
		expect(t("chart.name")).toBe("{unknown} {subject}");
	});
});
