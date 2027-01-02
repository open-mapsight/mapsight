import {describe, expect, it} from "vitest";

import type {TimeSeriesResponse} from "../types.js";
import {
	LOCAL_DATE_TIME_PATTERN,
	assertLocalDateTimeFields,
	parseLocalDateTime,
} from "./datetime.js";

describe("parseLocalDateTime", () => {
	it("parses API local datetime strings as UTC components", () => {
		const date = parseLocalDateTime("2026-06-08 14:30:00");
		expect(date.getUTCFullYear()).toBe(2026);
		expect(date.getUTCMonth()).toBe(5);
		expect(date.getUTCDate()).toBe(8);
		expect(date.getUTCHours()).toBe(14);
		expect(date.getUTCMinutes()).toBe(30);
	});

	it("uses the shared local datetime pattern for response validation", () => {
		const series: TimeSeriesResponse = {
			id: 150,
			stationId: "138969",
			fromDateTime: "2026-06-08 14:30:00",
			toDateTime: "2026-06-08 15:30:00",
			lastDateTime: "2026-06-08 15:30:00",
			resolution: "hourly",
			values: [{datetime: "2026-06-08 15:00:00", value: 12}],
		};

		expect(LOCAL_DATE_TIME_PATTERN.test(series.fromDateTime)).toBe(true);
		expect(() => assertLocalDateTimeFields(series)).not.toThrow();
		expect(() =>
			assertLocalDateTimeFields({
				...series,
				values: [{datetime: "2026-06-08T15:00:00Z", value: 12}],
			}),
		).toThrow(/values\[\]\.datetime/);
	});

	it("accepts valid leap days", () => {
		const date = parseLocalDateTime("2024-02-29 23:59:59");
		expect(date.getUTCFullYear()).toBe(2024);
		expect(date.getUTCMonth()).toBe(1);
		expect(date.getUTCDate()).toBe(29);
		expect(date.getUTCHours()).toBe(23);
		expect(date.getUTCMinutes()).toBe(59);
		expect(date.getUTCSeconds()).toBe(59);
	});

	it.each([
		["non-leap day", "2026-02-29 00:00:00"],
		["February 30", "2026-02-30 00:00:00"],
		["April 31", "2026-04-31 12:00:00"],
		["month 00", "2026-00-01 00:00:00"],
		["month 13", "2026-13-01 00:00:00"],
		["day 00", "2026-01-00 00:00:00"],
		["hour 24", "2026-01-01 24:00:00"],
		["minute 60", "2026-01-01 00:60:00"],
		["second 60", "2026-01-01 00:00:60"],
		["all out-of-range fields", "2026-13-45 99:99:99"],
	])(
		"rejects rollover or out-of-range datetime (%s: %s)",
		(_label, input) => {
			expect(() => parseLocalDateTime(input)).toThrow(
				/Invalid local datetime/,
			);
		},
	);

	it("rejects calendar-rollover datetimes in assertLocalDateTimeFields", () => {
		const validSeries: TimeSeriesResponse = {
			id: 150,
			stationId: "138969",
			fromDateTime: "2026-06-08 14:30:00",
			toDateTime: "2026-06-08 15:30:00",
			lastDateTime: "2026-06-08 15:30:00",
			resolution: "hourly",
			values: [{datetime: "2026-06-08 15:00:00", value: 12}],
		};

		expect(() =>
			assertLocalDateTimeFields({
				...validSeries,
				fromDateTime: "2026-02-30 00:00:00",
			}),
		).toThrow(/fromDateTime/);

		expect(() =>
			assertLocalDateTimeFields({
				...validSeries,
				values: [{datetime: "2026-02-29 00:00:00", value: 12}],
			}),
		).toThrow(/values\[\]\.datetime/);
	});
});
