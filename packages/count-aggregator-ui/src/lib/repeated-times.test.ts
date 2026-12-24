import {describe, expect, it} from "vitest";

import {findRepeatedTimes} from "./repeated-times.js";

const find = (...hours: number[]) =>
	findRepeatedTimes(hours.map((hour) => hour * 3_600_000));

describe("findRepeatedTimes", () => {
	it.each<{name: string; hours: number[]; repeated: number[]}>([
		{name: "hourly values", hours: [1, 2, 2, 3], repeated: [2]},
		{
			name: "values within the hour",
			hours: [1.5, 2, 2.5, 2, 2.5, 3, 3.5],
			repeated: [3, 4],
		},
		{
			name: "a period that ends in the second pass",
			hours: [2.25, 2.5, 2.75, 2],
			repeated: [3],
		},
		{
			name: "values from new to old",
			hours: [3, 2.5, 2, 2.5, 2, 1.5],
			repeated: [1, 2],
		},
		{
			name: "an invalid time",
			hours: [Number.NaN, 2, 2, 3],
			repeated: [2],
		},
		{
			name: "two readings with the same time",
			hours: [2, 2.25, 2.25, 2.5, 3],
			repeated: [],
		},
		{name: "no values", hours: [], repeated: []},
	])("finds the second pass in $name", ({hours, repeated}) => {
		expect(find(...hours)).toEqual(
			hours.map((_, index) => repeated.includes(index)),
		);
	});
});
