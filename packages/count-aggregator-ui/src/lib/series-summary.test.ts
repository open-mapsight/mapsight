import {describe, expect, it} from "vitest";

import {summarizeValues} from "./series-summary.js";

const at = (hour: number) => Date.UTC(2026, 0, 1, hour);
const values = (...entries: Array<[hour: number, value: number]>) =>
	entries.map(([hour, value]) => ({date: new Date(at(hour)), value}));

describe("summarizeValues", () => {
	it("returns total, highest and lowest value with their times", () => {
		expect(summarizeValues(values([0, 5], [1, 12], [2, 3]))).toEqual({
			count: 3,
			total: 20,
			max: {value: 12, date: at(1), count: 1},
			min: {value: 3, date: at(2), count: 1},
		});
	});

	it("reports the earliest time and the number of equal extremes", () => {
		const summary = summarizeValues(
			values([4, 0], [3, 7], [1, 7], [2, 0], [0, 0]),
		);

		expect(summary?.max).toEqual({value: 7, date: at(1), count: 2});
		expect(summary?.min).toEqual({value: 0, date: at(0), count: 3});
	});

	it("handles values below zero", () => {
		const summary = summarizeValues(values([0, -4], [1, -9]));

		expect(summary?.max.value).toBe(-4);
		expect(summary?.min.value).toBe(-9);
	});

	it("skips missing values and invalid dates", () => {
		expect(
			summarizeValues([
				{date: new Date(at(0)), value: Number.NaN},
				{date: new Date(Number.NaN), value: 99},
				{date: new Date(at(1)), value: 2},
			]),
		).toEqual({
			count: 1,
			total: 2,
			max: {value: 2, date: at(1), count: 1},
			min: {value: 2, date: at(1), count: 1},
		});
	});

	it("returns nothing without a usable value", () => {
		expect(summarizeValues([])).toBeUndefined();
		expect(summarizeValues(values([0, Number.NaN]))).toBeUndefined();
	});
});
