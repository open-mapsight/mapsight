import {parseLocalDateTime} from "@mapsight/count-aggregator-api";
import {describe, expect, it} from "vitest";

import type {BucketMetric, ChartSeries, DataResolution} from "../types";
import {mergeSeriesData} from "./chart-data.js";

function series(
	key: string,
	dates: Date[],
	metric: BucketMetric = "mean",
): ChartSeries {
	return {
		key,
		stationId: 1,
		metric,
		values: dates.map((date, i) => ({date, value: i * 10})),
	};
}

describe("mergeSeriesData", () => {
	it.each<[DataResolution, number]>([
		["5min", 5],
		["15min", 15],
		["hourly", 60],
	])(
		"inserts missing %s buckets when all stations have a gap",
		(resolution, minutes) => {
			const start = new Date(2026, 0, 1).getTime();
			const dates = [0, 3].map(
				(i) => new Date(start + i * minutes * 60_000),
			);
			const rows = mergeSeriesData(
				[series("a", dates), series("b", dates)],
				resolution,
			);
			expect(rows).toEqual([
				{date: start, a: 0, b: 0},
				{date: start + minutes * 60_000, a: null, b: null},
				{date: start + 2 * minutes * 60_000, a: null, b: null},
				{date: dates[1]!.getTime(), a: 10, b: 10},
			]);
		},
	);

	it("only merges existing timestamps without a resolution", () => {
		const start = new Date(2026, 0, 1).getTime();
		const dates = [0, 15, 45].map(
			(minutes) => new Date(start + minutes * 60_000),
		);
		const rows = mergeSeriesData([series("a", dates)], undefined);
		expect(rows).toEqual([
			{date: dates[0]!.getTime(), a: 0},
			{date: dates[1]!.getTime(), a: 10},
			{date: dates[2]!.getTime(), a: 20},
		]);
	});

	it("keeps missing stations and metrics null while retaining real zeros", () => {
		const dates = [1, 2, 3].map((day) => new Date(2026, 0, day));
		const input = [
			series("min", [dates[0]!, dates[2]!], "min"),
			series("max", dates, "max"),
		];
		const original = structuredClone(input);
		const rows = mergeSeriesData(input, "daily");
		expect(rows[1]).toEqual({
			date: dates[1]!.getTime(),
			min: null,
			max: 10,
		});
		expect(rows[0]?.min).toBe(0);
		expect(input).toEqual(original);
		expect(
			rows.flatMap((row) => (row.min === null ? [] : [row.min])),
		).toEqual([0, 10]);
	});

	it.each<[DataResolution, Date[]]>([
		[
			"daily",
			[
				new Date(2026, 2, 28),
				new Date(2026, 2, 29),
				new Date(2026, 2, 30),
			],
		],
		[
			"weekly",
			[
				new Date(2026, 9, 19),
				new Date(2026, 9, 26),
				new Date(2026, 10, 2),
			],
		],
		[
			"monthly",
			[
				new Date(2024, 0, 31),
				new Date(2024, 1, 29),
				new Date(2024, 2, 31),
			],
		],
		[
			"yearly",
			[
				new Date(2024, 1, 29),
				new Date(2025, 1, 28),
				new Date(2026, 1, 28),
			],
		],
	])("uses calendar steps for %s buckets", (resolution, dates) => {
		const rows = mergeSeriesData(
			[series("a", [dates[0]!, dates[2]!])],
			resolution,
		);
		expect(rows.map((row) => row.date)).toEqual(
			dates.map((date) => date.getTime()),
		);
		expect(rows[1]?.a).toBeNull();
		expect(mergeSeriesData([series("a", dates)], resolution)).toHaveLength(
			3,
		);
	});

	// API datetimes are parsed into UTC fields. Each case crosses a DST change in Europe/Berlin
	// or America/New_York, or a month end that local fields map to a different day.
	it.each<[DataResolution, string[]]>([
		["daily", ["2026-03-28", "2026-03-29", "2026-03-30"]],
		["daily", ["2026-03-07", "2026-03-08", "2026-03-09"]],
		["daily", ["2026-10-24", "2026-10-25", "2026-10-26"]],
		["daily", ["2026-10-31", "2026-11-01", "2026-11-02"]],
		["weekly", ["2026-03-23", "2026-03-30", "2026-04-06"]],
		["weekly", ["2026-03-02", "2026-03-09", "2026-03-16"]],
		["weekly", ["2026-10-19", "2026-10-26", "2026-11-02"]],
		["monthly", ["2026-02-01", "2026-03-01", "2026-04-01"]],
		["monthly", ["2026-03-01", "2026-04-01", "2026-05-01"]],
		["monthly", ["2026-10-01", "2026-11-01", "2026-12-01"]],
		["yearly", ["2024-03-30", "2025-03-30", "2026-03-30"]],
		["yearly", ["2023-03-01", "2024-03-01", "2025-03-01"]],
		["yearly", ["2025-01-01", "2026-01-01", "2027-01-01"]],
	])(
		"steps %s API buckets in UTC fields across DST changes (%j)",
		(resolution, days) => {
			const dates = days.map((day) =>
				parseLocalDateTime(`${day} 00:00:00`),
			);
			const complete = mergeSeriesData([series("a", dates)], resolution);
			expect(complete.map((row) => row.date)).toEqual(
				dates.map((date) => date.getTime()),
			);
			expect(complete.some((row) => row.a === null)).toBe(false);

			const gapped = mergeSeriesData(
				[series("a", [dates[0]!, dates[2]!])],
				resolution,
			);
			expect(gapped.map((row) => row.date)).toEqual(
				dates.map((date) => date.getTime()),
			);
			expect(gapped[1]?.a).toBeNull();
		},
	);

	it("steps API buckets that start after midnight in UTC fields", () => {
		const dates = ["2026-03-28", "2026-03-29", "2026-03-30"].map((day) =>
			parseLocalDateTime(`${day} 06:00:00`),
		);
		expect(
			mergeSeriesData([series("a", dates)], "daily").map((row) => row.a),
		).toEqual([0, 10, 20]);
		expect(
			mergeSeriesData([series("a", [dates[0]!, dates[2]!])], "daily").map(
				(row) => row.date,
			),
		).toEqual(dates.map((date) => date.getTime()));
	});

	it.each<[DataResolution, number, (index: number) => number]>([
		["daily", 365, (i) => Date.UTC(2026, 0, 1 + i)],
		["weekly", 53, (i) => Date.UTC(2025, 11, 29 + i * 7)],
		["monthly", 24, (i) => Date.UTC(2025, i, 1)],
		["yearly", 10, (i) => Date.UTC(2020 + i, 0, 1)],
	])(
		"keeps consecutive %s API buckets free of gap rows",
		(resolution, count, timestamp) => {
			const dates = Array.from(
				{length: count},
				(_, i) => new Date(timestamp(i)),
			);
			const rows = mergeSeriesData([series("a", dates)], resolution);
			expect(rows).toHaveLength(count);
			expect(rows.some((row) => row.a === null)).toBe(false);
			const deltas = rows
				.slice(1)
				.map((row, i) => row.date - rows[i]!.date);
			expect(Math.min(...deltas)).toBeGreaterThanOrEqual(
				24 * 60 * 60_000,
			);
		},
	);

	it("keeps stepping local-field dates in local time", () => {
		const dates = [
			new Date(2023, 2, 1),
			new Date(2024, 2, 1),
			new Date(2025, 2, 1),
		];
		const rows = mergeSeriesData(
			[series("a", [dates[0]!, dates[2]!])],
			"yearly",
		);
		expect(rows.map((row) => row.date)).toEqual(
			dates.map((date) => date.getTime()),
		);
		expect(rows[1]?.a).toBeNull();
	});

	it("sorts unsorted input and does not synthesize values for empty series", () => {
		const dates = [3, 1, 2].map((day) => new Date(2026, 0, day));
		const rows = mergeSeriesData(
			[series("a", dates), series("b", [])],
			"daily",
		);
		expect(rows.map((row) => row.a)).toEqual([10, 20, 0]);
		expect(rows.map((row) => row.b)).toEqual([null, null, null]);
		expect(mergeSeriesData([], "daily")).toEqual([]);
	});

	it("bounds expansion for long outages and preserves subsequent break markers", () => {
		const dates = [
			new Date(2000, 0, 1),
			new Date(2020, 0, 1),
			new Date(2026, 0, 1),
		];
		const rows = mergeSeriesData([series("a", dates)], "5min");
		expect(rows.length).toBeLessThanOrEqual(5004);
		const second = rows.findIndex(
			(row) => row.date === dates[1]!.getTime(),
		);
		expect(rows[second - 1]?.a).toBeNull();
		expect(rows[second + 1]?.a).toBeNull();
		expect(rows.at(-1)?.a).toBe(20);
	});

	it("shows the later reading of a repeated time with all its metrics", () => {
		const first = new Date(Date.UTC(2026, 9, 25, 2));
		const metric = (
			name: "min" | "max",
			...values: Array<[row: number, value: number]>
		): ChartSeries => ({
			key: name,
			stationId: 1,
			metric: name,
			values: values.map(([row, value]) => ({date: first, value, row})),
		});
		const other: ChartSeries = {
			...series("other", [first]),
			stationId: 2,
		};
		const min = metric("min", [2, 1]);
		const max = metric("max", [2, 5], [3, 7]);

		for (const input of [
			[min, max, other],
			[max, min, other],
		]) {
			expect(mergeSeriesData(input, "hourly")).toEqual([
				{date: first.getTime(), min: null, max: 7, other: 0},
			]);
		}
	});
});
