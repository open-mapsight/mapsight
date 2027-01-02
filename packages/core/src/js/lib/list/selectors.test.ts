import {expect, it} from "vitest";

import {createListFeatureSelector} from "./selectors";

const source = (id: string) => ({
	type: "noop",
	data: {
		type: "FeatureCollection",
		features: [{type: "Feature", id, geometry: null, properties: {}}],
	},
});

it("has no features while the list has no source", () => {
	const select = createListFeatureSelector("list", "featureSources");
	const listedIds = (featureSource?: string) =>
		select({
			list: {featureSource},
			featureSources: {a: source("in-a"), b: source("in-b")},
		})?.data?.features?.map((feature) => feature?.id);

	expect(listedIds()).toBeUndefined();
	expect(listedIds("a")).toEqual(["in-a"]);
	expect(listedIds()).toBeUndefined();
	expect(listedIds("b")).toEqual(["in-b"]);
});
