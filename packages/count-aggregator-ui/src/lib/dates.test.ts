import {parseLocalDateTime} from "@mapsight/count-aggregator-api";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {applyPresetDateRanges} from "../config/platform.js";
import {
	dateToYmd,
	formatChartAxisDate,
	localToUtcFields,
	ymdToDate,
} from "./dates.js";

describe("dates", () => {
	it("round-trips ymd dates", () => {
		const date = new Date(2024, 5, 15);
		expect(dateToYmd(date)).toBe("2024-06-15");
		expect(dateToYmd(ymdToDate("2024-06-15"))).toBe("2024-06-15");
	});
});

describe("applyPresetDateRanges", () => {
	it("finds min and max from day ranges", () => {
		const start = new Date(2024, 0, 1);
		const end = new Date(2024, 2, 1);

		const result = applyPresetDateRanges([
			{type: "day", date: end},
			{type: "day", date: start},
		]);

		expect(result.startDate).toEqual(start);
		expect(result.endDate).toEqual(end);
	});
});

describe.each(["UTC", "Europe/Berlin", "America/New_York"])(
	"formatChartAxisDate for visitors in %s",
	(timeZone) => {
		beforeEach(() => void vi.stubEnv("TZ", timeZone));
		afterEach(() => void vi.unstubAllEnvs());

		const day = (value: string) => new Date(`${value}T00:00:00Z`);
		const tick = parseLocalDateTime("2026-10-02 14:30:00").getTime();
		const label = (
			resolution: Parameters<typeof formatChartAxisDate>[1],
			startDate?: string,
			endDate = "2026-10-02",
		) =>
			formatChartAxisDate(tick, resolution, {
				locale: "de",
				range: startDate
					? {startDate: day(startDate), endDate: day(endDate)}
					: undefined,
			});

		it.each(["5min", "15min", "hourly"] as const)(
			"shows the station's time for %s data",
			(resolution) => {
				expect(label(resolution)).toBe("14:30");
				expect(label(resolution, "2026-10-02")).toBe("14:30");
				expect(label(resolution, "2026-10-01")).toBe("2. Okt., 14:30");
				expect(label(resolution, "2025-12-31")).toBe(
					"2. Okt. 26, 14:30",
				);
			},
		);

		it("shows calendar buckets that start at midnight", () => {
			const format = (
				resolution: Parameters<typeof formatChartAxisDate>[1],
			) =>
				formatChartAxisDate(day("2026-01-01").getTime(), resolution, {
					locale: "de",
				});
			expect(format("daily")).toBe("1. Jan.");
			expect(format("weekly")).toBe("1. Jan.");
			expect(format("monthly")).toBe("Jan. 26");
			expect(format("yearly")).toBe("2026");
		});

		it("supports dates in the browser's time zone", () => {
			const local = new Date(2026, 9, 2, 14, 30);
			expect(
				formatChartAxisDate(local.getTime(), "hourly", {
					locale: "de",
					dateFields: "local",
					range: {
						startDate: new Date(2026, 9, 1, 23),
						endDate: local,
					},
				}),
			).toBe("2. Okt., 14:30");
		});

		it("moves a picked day to UTC fields", () => {
			for (const picked of ["2026-01-15", "2026-07-15"]) {
				expect(localToUtcFields(ymdToDate(picked))).toEqual(
					day(picked),
				);
			}
		});

		it("does not throw when range contains an invalid Date", () => {
			expect(() =>
				formatChartAxisDate(tick, "hourly", {
					locale: "de",
					range: {
						startDate: new Date(NaN),
						endDate: new Date(NaN),
					},
				}),
			).not.toThrow();
			expect(
				formatChartAxisDate(tick, "hourly", {
					locale: "de",
					range: {
						startDate: new Date(NaN),
						endDate: day("2026-10-02"),
					},
				}),
			).toBe("2. Okt. 26, 14:30");
		});
	},
);
