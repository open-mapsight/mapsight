import type {DataValuePoint} from "@mapsight/count-aggregator-api";
import {describe, expect, it} from "vitest";

import type {BucketMetric, ChartSeries} from "../types/index.js";
import {buildTableRows, getSeriesMetrics} from "./series-table.js";
import {mapDataValuePointsToChartPoints} from "./time-series.js";

const at = (hour: number) => Date.UTC(2026, 9, 25) + hour * 3_600_000;

function series(
	stationId: number,
	metric: BucketMetric,
	...values: Array<[hour: number, value: number]>
): ChartSeries {
	return {
		key: `station_${stationId}_${metric}`,
		stationId,
		metric,
		values: values.map(([hour, value]) => ({
			date: new Date(at(hour)),
			value,
		})),
	};
}

describe("buildTableRows", () => {
	it("lists station by station, each in the order of its values", () => {
		expect(
			buildTableRows([
				series(7, "sum", [1, 11], [0, 10]),
				series(2, "sum", [0, 20], [1, 21]),
			]),
		).toEqual([
			{stationId: 7, date: at(1), values: [11]},
			{stationId: 7, date: at(0), values: [10]},
			{stationId: 2, date: at(0), values: [20]},
			{stationId: 2, date: at(1), values: [21]},
		]);
	});

	it("puts the metrics of a station side by side and leaves missing ones empty", () => {
		const input = [
			series(1, "min", [0, 1], [1, Number.NaN]),
			series(1, "max", [0, 9], [2, 8]),
		];

		expect(getSeriesMetrics(input)).toEqual(["min", "max"]);
		expect(buildTableRows(input)).toEqual([
			{stationId: 1, date: at(0), values: [1, 9]},
			{stationId: 1, date: at(1), values: [null, null]},
			{stationId: 1, date: at(2), values: [null, 8]},
		]);
	});

	it("keeps both readings of the hour that repeats when clocks go back", () => {
		expect(
			buildTableRows([
				series(1, "min", [1, 1], [2, 2], [2, 3], [3, 4]),
				series(1, "max", [1, 5], [2, 6], [2, 7], [3, 8]),
			]),
		).toEqual([
			{stationId: 1, date: at(1), values: [1, 5]},
			{stationId: 1, date: at(2), values: [2, 6]},
			{stationId: 1, date: at(2), values: [3, 7]},
			{stationId: 1, date: at(3), values: [4, 8]},
		]);
	});

	it("keeps both passes through the repeated hour in order at a finer resolution", () => {
		const pass = [2, 2.25, 2.5, 2.75];
		const hours = [1.75, ...pass, ...pass, 3];
		const input = [7, 2].flatMap((stationId) => [
			series(
				stationId,
				"min",
				...hours.map((hour, index): [number, number] => [hour, index]),
			),
			series(
				stationId,
				"max",
				...hours.map((hour, index): [number, number] => [
					hour,
					100 + index,
				]),
			),
		]);

		expect(buildTableRows(input)).toEqual(
			[7, 2].flatMap((stationId) =>
				hours.map((hour, index) => ({
					stationId,
					date: at(hour),
					values: [index, 100 + index],
				})),
			),
		);
	});

	it("puts a value that only a later metric has in its place", () => {
		expect(
			buildTableRows([
				series(1, "min", [0, 1], [2, 3], [5, 6]),
				series(1, "max", [1, 7], [2, 8], [3, 9], [4, 10], [6, 11]),
			]),
		).toEqual([
			{stationId: 1, date: at(0), values: [1, null]},
			{stationId: 1, date: at(1), values: [null, 7]},
			{stationId: 1, date: at(2), values: [3, 8]},
			{stationId: 1, date: at(3), values: [null, 9]},
			{stationId: 1, date: at(4), values: [null, 10]},
			{stationId: 1, date: at(5), values: [6, null]},
			{stationId: 1, date: at(6), values: [null, 11]},
		]);
	});

	it("aligns metrics by time if only some of their values know their row", () => {
		const max = series(1, "max", [0, 5], [1, 6]);
		max.values.forEach((value, row) => Object.assign(value, {row}));

		expect(buildTableRows([series(1, "min", [0, 1], [1, 2]), max])).toEqual(
			[
				{stationId: 1, date: at(0), values: [1, 5]},
				{stationId: 1, date: at(1), values: [2, 6]},
			],
		);
	});

	it("keeps the passes apart if only a later metric has a value", () => {
		expect(
			buildTableRows([
				series(1, "min", [2, 1], [2.5, 2], [2, 4], [2.5, 5]),
				series(1, "max", [2, 11], [2.5, 12], [2.75, 13], [2, 14]),
			]),
		).toEqual([
			{stationId: 1, date: at(2), values: [1, 11]},
			{stationId: 1, date: at(2.5), values: [2, 12]},
			{stationId: 1, date: at(2.75), values: [null, 13]},
			{stationId: 1, date: at(2), values: [4, 14]},
			{stationId: 1, date: at(2.5), values: [5, null]},
		]);
	});

	it("shows all values that come from several responses", () => {
		const input = (["min", "max"] as const).map((metric) => {
			const joined = series(1, metric, [0, 1], [2, 2], [2, 3], [8, 4]);
			[0, 1, 2, 0].forEach((row, index) => {
				joined.values[index]!.row = row;
			});
			return joined;
		});

		expect(buildTableRows(input).map(({values}) => values)).toEqual([
			[1, 1],
			[2, 2],
			[3, 3],
			[4, 4],
		]);
	});

	it("adds no rows for gaps", () => {
		expect(
			buildTableRows([series(1, "sum", [0, 1], [5, 2])]).map(
				({date}) => date,
			),
		).toEqual([at(0), at(5)]);
	});
});

describe("buildTableRows with a response of the API", () => {
	/** The hour from 2 to 3 twice, as "HH:mm", with a minimum and a maximum. */
	function rowsOf(
		response: Array<[time: string, min: number | null, max: number | null]>,
		stationIds = [1],
	) {
		const points: DataValuePoint[] = response.map(([time, min, max]) => ({
			datetime: `2026-10-25 ${time}:00`,
			value: min,
			min,
			max,
		}));

		return buildTableRows(
			stationIds.flatMap((stationId) =>
				(["min", "max"] as const).map((metric) => ({
					key: `station_${stationId}_${metric}`,
					stationId,
					metric,
					values: mapDataValuePointsToChartPoints(points, metric),
				})),
			),
		).map(({stationId, date, values}) => [
			stationId,
			new Date(date).toISOString().slice(11, 16),
			...values,
		]);
	}

	it.each([
		[
			"in the first pass",
			[
				["01:00", 1, 11],
				["02:00", null, 12],
				["02:00", 3, 13],
				["03:00", 4, 14],
			],
		],
		[
			"in the second pass",
			[
				["01:00", 1, 11],
				["02:00", 2, 12],
				["02:00", 3, null],
				["03:00", 4, 14],
			],
		],
		[
			"in each pass at a finer resolution",
			[
				["01:45", 1, 11],
				["02:00", 2, 12],
				["02:15", null, 13],
				["02:30", 4, 14],
				["02:45", null, 15],
				["02:00", 6, null],
				["02:15", 7, 17],
				["02:30", null, 18],
				["02:45", 9, 19],
				["03:00", 10, 20],
			],
		],
	] as Array<[string, Parameters<typeof rowsOf>[0]]>)(
		"keeps a value that is missing %s in its own row",
		(_, response) => {
			expect(rowsOf(response, [7, 2])).toEqual(
				[7, 2].flatMap((stationId) =>
					response.map((row) => [stationId, ...row]),
				),
			);
		},
	);
});
