import {describe, expect, it, vi} from "vitest";

import type {Feature} from "@mapsight/core/types";

import timeFilter, {type TimeFilterState} from "./time-filter";

// The time filter does not use the feature source id.
const filterByTime = timeFilter as (
	features: Feature[],
	filterState: TimeFilterState,
) => Feature[];

const event = (id: string, start: string, end: string) =>
	({id, when: {start, end}}) as unknown as Feature;

const ids = (features: Feature[]) =>
	features.map((feature) => (feature as {id?: string}).id);

describe("timeFilter", () => {
	const past = event("past", "2000-01-01T00:00:00Z", "2000-01-02T00:00:00Z");
	const ongoing = event(
		"ongoing",
		"2000-01-01T00:00:00Z",
		"2999-01-01T00:00:00Z",
	);
	const features = [past, ongoing];

	it("keeps features that end on or after fromDate", () => {
		expect(
			ids(
				filterByTime(features, {
					options: {fromDate: "2000-06-01T00:00:00Z"},
				}),
			),
		).toEqual(["ongoing"]);
	});

	it("with only toDate, keeps features that started by then and have not ended", () => {
		expect(
			ids(
				filterByTime(features, {
					options: {toDate: "2100-01-01T00:00:00Z"},
				}),
			),
		).toEqual(["ongoing"]);
	});

	it("leaves features without a range alone when no dates are set", () => {
		expect(filterByTime(features, {options: {}})).toBe(features);
	});

	it("with allowEmpty and no dates, filters out past and undated features without throwing", () => {
		const undated = {id: "undated"} as unknown as Feature;
		const missingEnd = {
			id: "missing-end",
			when: {start: "2000-01-01T00:00:00Z"},
		} as unknown as Feature;

		expect(
			ids(
				filterByTime([past, ongoing, undated, missingEnd], {
					options: {allowEmpty: true},
				}),
			),
		).toEqual(["ongoing"]);
	});

	it("keeps features overlapping both fromDate and toDate", () => {
		const future = event(
			"future",
			"2500-01-01T00:00:00Z",
			"2500-01-02T00:00:00Z",
		);
		expect(
			ids(
				filterByTime([past, ongoing, future], {
					options: {
						fromDate: "2020-01-01T00:00:00Z",
						toDate: "2100-01-01T00:00:00Z",
					},
				}),
			),
		).toEqual(["ongoing"]);
	});

	it("compares ISO timestamps numerically across timezone offsets and fractional seconds", () => {
		// 13:00+02:00 is 11:00Z (before 12:00Z)
		const plusOffset = event(
			"plus-offset",
			"2026-05-10T13:00:00+02:00",
			"2026-05-10T13:30:00+02:00",
		);
		// 11:00-02:00 is 13:00Z (after 12:00Z)
		const minusOffset = event(
			"minus-offset",
			"2026-05-10T11:00:00-02:00",
			"2026-05-10T11:30:00-02:00",
		);
		// Exact equality across Z vs .000Z
		const exactNoMs = event(
			"exact-no-ms",
			"2026-05-10T12:00:00Z",
			"2026-05-10T12:00:00Z",
		);
		const exactWithMs = event(
			"exact-with-ms",
			"2026-05-10T12:00:00.000Z",
			"2026-05-10T12:00:00.000Z",
		);
		const invalidDates = event("invalid", "not-a-date", "also-invalid");
		const all = [
			plusOffset,
			minusOffset,
			exactNoMs,
			exactWithMs,
			invalidDates,
		];

		// fromDate = 12:00:00.000Z -> excludes plusOffset (ends 11:30Z), includes minusOffset & both exact events
		expect(
			ids(
				filterByTime(all, {
					options: {fromDate: "2026-05-10T12:00:00.000Z"},
				}),
			),
		).toEqual(["minus-offset", "exact-no-ms", "exact-with-ms"]);

		// fromDate without milliseconds (Z) still matches exactWithMs (.000Z)
		expect(
			ids(
				filterByTime([exactWithMs], {
					options: {fromDate: "2026-05-10T12:00:00Z"},
				}),
			),
		).toEqual(["exact-with-ms"]);

		// toDate = 12:00:00.000Z with earlier fromDate -> includes plusOffset (starts 11:00Z) & both exact events, excludes minusOffset (starts 13:00Z)
		expect(
			ids(
				filterByTime(all, {
					options: {
						fromDate: "2026-05-10T00:00:00Z",
						toDate: "2026-05-10T12:00:00.000Z",
					},
				}),
			),
		).toEqual(["plus-offset", "exact-no-ms", "exact-with-ms"]);

		// Invalid non-empty bounds return empty rather than throwing or ignoring the bound
		expect(filterByTime(all, {options: {fromDate: "not-a-date"}})).toEqual(
			[],
		);
		expect(filterByTime(all, {options: {toDate: "not-a-date"}})).toEqual(
			[],
		);
	});

	it("warns once in development about a date-time without a time zone", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		vi.stubEnv("NODE_ENV", "development");
		const filter = (fromDate: string) =>
			filterByTime(features, {options: {fromDate}});

		filter("2026-06-01");
		filter("2026-06-01T00:30:00Z");
		filter("2026-06-01T00:30:00.000+02:00");
		expect(warn).not.toHaveBeenCalled();

		filter("2026-06-01T00:30:00");
		filter("2026-06-01T00:30:00");
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.lastCall![0]).toContain("2026-06-01T00:30:00");

		vi.unstubAllEnvs();
		filter("2026-06-02T00:30:00");
		expect(warn).toHaveBeenCalledTimes(1);
		vi.restoreAllMocks();
	});
});
