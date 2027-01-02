import {describe, expect, it} from "vitest";

import {
	MIN_MAP_HEIGHT_PX,
	MIN_SHEET_HEIGHT_PX,
	normalizeSnapRatios,
	snapHeightBounds,
	snapHeightsForViewport,
} from "./snaps";

describe("feature selection sheet snaps", () => {
	it("defaults to half and four fifths of the viewport", () => {
		expect(normalizeSnapRatios(undefined)).toEqual([0.5, 0.8]);
		expect(snapHeightsForViewport([0.5, 0.8], 844)).toEqual([422, 675]);
	});

	it("sorts valid fractions and drops invalid ones", () => {
		expect(
			normalizeSnapRatios([0.9, 0.4, 0.4, 0, 1.2, Number.NaN]),
		).toEqual([0.4, 0.9]);
		expect(normalizeSnapRatios([2, -1])).toEqual([0.5, 0.8]);
	});

	it("clamps extreme fractions to usable sheet and map bounds and deduplicates", () => {
		expect(snapHeightsForViewport([0.0001], 800)).toEqual([
			MIN_SHEET_HEIGHT_PX,
		]);
		expect(snapHeightsForViewport([0.0001, 0.05], 800)).toEqual([
			MIN_SHEET_HEIGHT_PX,
		]);
		expect(snapHeightsForViewport([1], 800)).toEqual([
			800 - MIN_MAP_HEIGHT_PX,
		]);
		expect(snapHeightsForViewport([0.95, 1], 800)).toEqual([
			800 - MIN_MAP_HEIGHT_PX,
		]);
	});

	it("respects a shorter available layout height from host or browser chrome", () => {
		expect(snapHeightsForViewport([0.5, 0.8], 800, 500)).toEqual([
			250, 400,
		]);
		expect(snapHeightsForViewport([0.5, 0.95, 1], 800, 500)).toEqual([
			250,
			500 - MIN_MAP_HEIGHT_PX,
		]);
		expect(snapHeightsForViewport([0.5, 0.8], 800, 0)).toEqual([0]);
	});

	it("keeps min <= max and does not repeat a height on a tiny viewport", () => {
		expect(snapHeightBounds(100)).toEqual({min: 67, max: 67});
		expect(snapHeightsForViewport([0.5, 0.501], 100)).toEqual([67]);
	});
});
