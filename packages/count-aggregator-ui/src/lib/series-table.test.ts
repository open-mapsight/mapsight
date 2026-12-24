import {describe, expect, it} from "vitest";

import type {BucketMetric, ChartSeries} from "../types/index.js";
import {buildTableRows, getSeriesMetrics} from "./series-table.js";

const at = (hour: number) => Date.UTC(2026, 9, 25, hour);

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
	it("lists station by station in the given order, each in order of time", () => {
		expect(
			buildTableRows([
				series(7, "sum", [1, 11], [0, 10]),
				series(2, "sum", [0, 20], [1, 21]),
			]),
		).toEqual([
			{stationId: 7, date: at(0), values: [10]},
			{stationId: 7, date: at(1), values: [11]},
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

	it("adds no rows for gaps", () => {
		expect(
			buildTableRows([series(1, "sum", [0, 1], [5, 2])]).map(
				({date}) => date,
			),
		).toEqual([at(0), at(5)]);
	});
});
