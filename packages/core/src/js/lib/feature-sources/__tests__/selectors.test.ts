import {describe, expect, it} from "vitest";

import {
	STATUS_ERROR,
	STATUS_OK,
	createFilteredFeatureSourceSelector,
	findFeatureInFeatureSourcesById,
	findFeatureSourceIdForFeatureId,
	getFeatureSourceStatus,
	getGroupedTagsWithCountFromFeatures,
	hasFeatureSourceLoadError,
} from "@/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@/lib/feature-sources/types";
import {addFilterFunction} from "@/lib/filter/selectors";
import type {Feature, State} from "@/types";

const visibleFeature = {
	id: "visible",
	type: "Feature",
	geometry: {
		type: "Point",
		coordinates: [10, 10],
	},
	properties: {visible: true},
} satisfies Feature;

const hiddenFeature = {
	id: "hidden",
	type: "Feature",
	geometry: {
		type: "Point",
		coordinates: [20, 20],
	},
	properties: {visible: false},
} satisfies Feature;

const featureSources = {
	places: {
		type: "local",
		filters: ["testVisibleOnly"],
		data: {
			type: "FeatureCollection",
			features: [visibleFeature, hiddenFeature],
		},
		ids: ["visible", "hidden"],
		featuresById: {
			visible: visibleFeature,
			hidden: hiddenFeature,
		},
		lastUpdate: null,
		lastActionType: null,
	},
} satisfies FeatureSourcesState;

describe("feature source selectors", () => {
	it("treats empty error strings as failed loads", () => {
		expect(hasFeatureSourceLoadError({error: ""} as never)).toBe(true);
		expect(
			getFeatureSourceStatus({
				error: "",
				isLoading: false,
			} as never),
		).toBe(STATUS_ERROR);
		expect(
			getFeatureSourceStatus({
				isLoading: false,
			} as never),
		).toBe(STATUS_OK);
	});

	it("finds features through the feature source id index", () => {
		expect(findFeatureInFeatureSourcesById(featureSources, "visible")).toBe(
			visibleFeature,
		);
		expect(
			findFeatureInFeatureSourcesById(featureSources, "missing"),
		).toBeNull();
	});

	it("prefers a concrete source id over a combined union", () => {
		const withCombined = {
			...featureSources,
			listCombined: {
				type: "combined",
				featureSourceNames: ["places"],
				data: {
					type: "FeatureCollection",
					features: [visibleFeature],
				},
				ids: ["visible"],
				featuresById: {visible: visibleFeature},
				lastUpdate: null,
				lastActionType: null,
			},
		} satisfies FeatureSourcesState;

		expect(findFeatureSourceIdForFeatureId(withCombined, "visible")).toBe(
			"places",
		);
		expect(
			findFeatureSourceIdForFeatureId(withCombined, "visible", {
				skipIds: ["places"],
			}),
		).toBe("listCombined");
		expect(findFeatureSourceIdForFeatureId(withCombined, "missing")).toBe(
			null,
		);
	});

	it("keeps filtered data and derived indexes in sync", () => {
		addFilterFunction("testVisibleOnly", (features) =>
			features.filter((feature) => feature.properties.visible),
		);
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);

		const result = selector({
			featureSources,
			testVisibleOnly: true,
		} satisfies State);

		expect(result?.data?.features).toEqual([visibleFeature]);
		expect(result?.ids).toEqual(["visible"]);
		expect(result?.featuresById).toEqual({visible: visibleFeature});
	});

	it.each(["constructor", "toString", "__proto__"])(
		"indexes %s in filtered views and keeps the first visible duplicate",
		(id) => {
			addFilterFunction("testVisibleOnly", (features) =>
				features.filter((feature) => feature.properties.visible),
			);
			const first = {...visibleFeature, id};
			const second = {
				...first,
				properties: {visible: true, duplicate: true},
			};
			const result = createFilteredFeatureSourceSelector(
				"featureSources",
				"places",
			)({
				featureSources: {
					places: {
						...featureSources.places,
						data: {
							type: "FeatureCollection",
							features: [hiddenFeature, first, second],
						},
					},
				},
				testVisibleOnly: true,
			} satisfies State);
			expect(result?.ids).toEqual([id, id]);
			expect(result?.featuresById?.[id]).toBe(first);
			expect(findFeatureInFeatureSourcesById({places: result!}, id)).toBe(
				first,
			);
		},
	);

	it("reuses the previous filtered state when only collection metadata changed", () => {
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const featuresKey = "same-features";
		const firstState = {
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
					lastUpdate: 1,
					data: {
						...featureSources.places.data,
						buildTimestamp: "t1",
					},
				},
			},
		} satisfies State;
		const secondState = {
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
					lastUpdate: 2,
					isLoading: true,
					data: {
						...featureSources.places.data,
						buildTimestamp: "t2",
					},
				},
			},
		} satisfies State;

		const first = selector(firstState);
		const second = selector(secondState);

		expect(second).not.toBe(first);
		expect(second?.data?.features).toBe(first?.data?.features);
		expect(
			(second?.data as {buildTimestamp?: string} | undefined)
				?.buildTimestamp,
		).toBe("t2");
		expect(second?.ids).toEqual(first?.ids);
		expect(second?.isLoading).toBe(true);
		expect(first?.isLoading).not.toBe(true);
	});

	it("forwards load errors when the features fingerprint is unchanged", () => {
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const featuresKey = "same-features";
		selector({
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
				},
			},
		} satisfies State);

		const failed = selector({
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
					error: "timeout",
					isLoading: false,
				},
			},
		} satisfies State);

		expect(failed?.error).toBe("timeout");
		expect(failed?.data?.features).toEqual([visibleFeature]);
		expect(failed?.isLoading).toBe(false);
	});

	it("returns the same reference while the source and its filter values are unchanged", () => {
		addFilterFunction("testVisibleOnly", (features) =>
			features.filter((feature) => feature.properties.visible),
		);
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const places = {...featureSources.places, featuresKey: "same-features"};

		const first = selector({
			featureSources: {places},
			testVisibleOnly: true,
			unrelated: 1,
		} satisfies State);
		// Another slice changed (any dispatch elsewhere in the store).
		const second = selector({
			featureSources: {places},
			testVisibleOnly: true,
			unrelated: 2,
		} satisfies State);

		expect(second).toBe(first);
	});

	it("returns a new result when a filter value changes", () => {
		addFilterFunction("testVisibleOnly", (features) =>
			features.filter((feature) => feature.properties.visible),
		);
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const places = {...featureSources.places, featuresKey: "same-features"};

		const first = selector({
			featureSources: {places},
			testVisibleOnly: true,
		} satisfies State);
		const second = selector({
			featureSources: {places},
			testVisibleOnly: "changed",
		} satisfies State);

		expect(second).not.toBe(first);
	});

	it("reapplies filters when their configured order changes", () => {
		addFilterFunction("testTakeFirst", (features) => features.slice(0, 1));
		addFilterFunction("testTakeLast", (features) => features.slice(-1));
		const selector = createFilteredFeatureSourceSelector(
			"featureSources",
			"places",
		);
		const featuresKey = "same-features";
		const first = selector({
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
					filters: ["testTakeFirst", "testTakeLast"],
				},
			},
		} satisfies State);
		const reordered = selector({
			featureSources: {
				places: {
					...featureSources.places,
					featuresKey,
					filters: ["testTakeLast", "testTakeFirst"],
				},
			},
		} satisfies State);

		expect(first?.data?.features).toEqual([visibleFeature]);
		expect(reordered?.data?.features).toEqual([hiddenFeature]);
	});
});

describe("getGroupedTagsWithCountFromFeatures", () => {
	it("counts features per group and tag, whatever their names are", () => {
		const names = ["constructor", "toString", "__proto__", "Kind"];
		const place = (tagNames: string[]): Feature => ({
			...visibleFeature,
			properties: {
				tagGroups: Object.fromEntries(
					names.map((name) => [name, {tags: tagNames}]),
				),
			},
		});
		const counts = getGroupedTagsWithCountFromFeatures([
			place(names),
			place(["Kind"]),
			place([]),
		]);

		expect(Object.keys(counts)).toEqual(names);
		for (const {count, tags} of Object.values(counts)) {
			expect(count).toBe(2);
			expect(Object.entries(tags)).toEqual([
				["constructor", 1],
				["toString", 1],
				["__proto__", 1],
				["Kind", 2],
			]);
			expect(Object.getPrototypeOf(tags)).toBe(Object.prototype);
		}
		expect(Object.getPrototypeOf(counts)).toBe(Object.prototype);
		expect(getGroupedTagsWithCountFromFeatures([])).toStrictEqual({});
	});
});
