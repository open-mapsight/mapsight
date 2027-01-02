import {describe, expect, it} from "vitest";

import {collectProtectedFeatureSources} from "@/lib/feature-sources/tiered-cache/protection";
import type {FeatureSourcesState} from "@/lib/feature-sources/types";
import type {State} from "@/types";

function makeFeature(id: string) {
	return {
		id,
		type: "Feature" as const,
		properties: {name: id},
		geometry: {type: "Point" as const, coordinates: [10, 52]},
	};
}

function makeSource(
	overrides: Partial<FeatureSourcesState[string]> = {},
): FeatureSourcesState[string] {
	return {
		type: "xhr-json",
		url: "/data.geojson",
		data: {type: "FeatureCollection", features: []},
		lastUpdate: 1,
		lastActionType: "DATA_LOADED",
		...overrides,
	};
}

describe("collectProtectedFeatureSources", () => {
	it("protects visible layers, selected features, active list, loading, edited, pinned, and custom sources", () => {
		const f1 = makeFeature("feat-1");
		const state: State = {
			featureSources: {
				visibleRendered: makeSource(),
				visibleDeclared: makeSource(),
				hiddenSource: makeSource(),
				selectedSource: makeSource({
					data: {type: "FeatureCollection", features: [f1]},
					ids: ["feat-1"],
					featuresById: {"feat-1": f1},
				}),
				listedSource: makeSource(),
				loadingSource: makeSource({isLoading: true}),
				editedSource: makeSource({
					lastActionType: "MAPSIGHT_FEATURE_SOURCE_DATA_ADD_FEATURE",
				}),
				pinnedSource: makeSource(),
				customSource: makeSource(),
			},
			map: {
				visibleLayers: ["layer-rendered"],
				layers: {
					"layer-rendered": {
						options: {
							visible: false,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "visibleRendered",
									featureSourcesControllerName:
										"featureSources",
								},
							},
						},
					},
					"layer-declared": {
						options: {
							visible: true,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "visibleDeclared",
									featureSourcesControllerName:
										"featureSources",
								},
							},
						},
					},
					"layer-hidden": {
						options: {
							visible: false,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: "hiddenSource",
									featureSourcesControllerName:
										"featureSources",
								},
							},
						},
					},
				},
			},
			featureSelections: {
				select: {features: ["feat-1"]},
			},
			list: {
				visible: true,
				featureSource: "listedSource",
			},
		};

		const result = collectProtectedFeatureSources(state, {
			pinnedSourceIds: ["pinnedSource"],
			getProtectedSourceIds: () => ["customSource"],
		});

		expect(result.get("visibleRendered")?.has("visible")).toBe(true);
		expect(result.get("visibleDeclared")?.has("visible")).toBe(true);
		expect(result.get("selectedSource")?.has("selected")).toBe(true);
		expect(result.get("listedSource")?.has("listed")).toBe(true);
		expect(result.get("loadingSource")?.has("loading")).toBe(true);
		expect(result.get("editedSource")?.has("edited")).toBe(true);
		expect(result.get("pinnedSource")?.has("pinned")).toBe(true);
		expect(result.get("customSource")?.has("custom")).toBe(true);
		expect(result.has("hiddenSource")).toBe(false);
	});

	it("ignores hidden feature lists (`list.visible === false`)", () => {
		const state: State = {
			featureSources: {places: makeSource()},
			list: {visible: false, featureSource: "places"},
		};
		const result = collectProtectedFeatureSources(state);
		expect(result.has("places")).toBe(false);
	});

	it("propagates transitive protection across nested combined sources and cyclic dependencies", () => {
		const state: State = {
			featureSources: {
				topCombined: makeSource({
					type: "combined",
					url: undefined,
					featureSourceNames: ["nestedCombined", "leafA"],
				}),
				nestedCombined: makeSource({
					type: "combined",
					url: undefined,
					featureSourceNames: ["leafB", "topCombined"],
				}),
				leafA: makeSource(),
				leafB: makeSource(),
				depC: makeSource(),
				unrelated: makeSource(),
			},
		};

		const result = collectProtectedFeatureSources(state, {
			pinnedSourceIds: ["topCombined"],
			dependencies: {
				leafB: ["depC"],
				depC: ["leafA"],
			},
		});

		expect(result.get("topCombined")?.has("pinned")).toBe(true);
		expect(result.get("nestedCombined")?.has("combined-member")).toBe(true);
		expect(result.get("leafA")?.has("combined-member")).toBe(true);
		expect(result.get("leafB")?.has("combined-member")).toBe(true);
		expect(result.get("depC")?.has("dependency")).toBe(true);
		expect(result.has("unrelated")).toBe(false);
	});
});
