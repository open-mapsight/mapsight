import {describe, expect, it} from "vitest";

import type {Feature} from "@mapsight/core/types";

import timeFilter from "./time-filter";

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
				timeFilter(
					features,
					{options: {fromDate: "2000-06-01T00:00:00Z"}},
					"source",
				),
			),
		).toEqual(["ongoing"]);
	});

	it("with only toDate, keeps features that started by then and have not ended", () => {
		expect(
			ids(
				timeFilter(
					features,
					{options: {toDate: "2100-01-01T00:00:00Z"}},
					"source",
				),
			),
		).toEqual(["ongoing"]);
	});

	it("leaves features without a range alone when no dates are set", () => {
		expect(timeFilter(features, {options: {}}, "source")).toBe(features);
	});
});
