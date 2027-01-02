import {expect, it} from "vitest";

import type {MapsightUiFeature} from "../types";
import sortFeaturesByDistance, {
	haversineDistance,
} from "./sort-features-by-distance";

it("ignores additional coordinate values when computing distance", () => {
	expect(haversineDistance([10, 52, 100, 1], [11, 53, 200, 2])).toBe(
		haversineDistance([10, 52], [11, 53]),
	);
});

const places = {center: {title: "Center", x: 10, y: 52}};

const feature = (id: string, lon?: number): MapsightUiFeature =>
	({
		type: "Feature",
		id,
		geometry:
			lon === undefined ? null : {type: "Point", coordinates: [lon, 52]},
		properties: {},
	}) as MapsightUiFeature;

it("measures the distance of every feature once per sort", () => {
	const count = 200;
	// A fixed shuffle, so that the sort has to compare many pairs.
	const features = Array.from({length: count}, (_, i) =>
		feature(String((i * 73) % count)),
	);
	let measured = 0;

	const sorted = sortFeaturesByDistance(features, places, "center", {
		featureAnchorSelector: ({id}) =>
			Object.defineProperty([0, 52], 0, {
				get() {
					measured++;
					return 10 + Number(id) / 1000;
				},
			}),
	});

	expect(sorted.map(({id}) => Number(id))).toEqual(
		Array.from({length: count}, (_, i) => i),
	);
	expect(measured).toBe(count);
});

it("keeps features without a position last, in their given order", () => {
	const sorted = sortFeaturesByDistance(
		[feature("a"), feature("far", 11), feature("b"), feature("near", 10.1)],
		places,
		"center",
	);

	expect(sorted.map(({id}) => id)).toEqual(["near", "far", "a", "b"]);
});
