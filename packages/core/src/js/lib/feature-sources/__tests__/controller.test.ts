import {describe, expect, it, vi} from "vitest";

import {
	ACTION_MERGE,
	ACTION_MERGE_CONFIG,
	ACTION_SET,
} from "@/lib/base/reducer";
import {
	FEATURE_SOURCE_DATA_ADD_FEATURE,
	FEATURE_SOURCE_DATA_REDO,
	FEATURE_SOURCE_DATA_UNDO,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@/lib/feature-sources/actions";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import * as featuresKey from "@/lib/feature-sources/features-key";
import type {FeatureSourcesState} from "@/lib/feature-sources/types";
import type {Feature} from "@/types";

const controller = new FeatureSourcesController("featureSources");

function mergeAt(path: string[], value: unknown) {
	return {
		type: ACTION_MERGE,
		path,
		value,
	};
}

function addFeatureAction(id: string, feature: Feature) {
	return {
		type: FEATURE_SOURCE_DATA_ADD_FEATURE,
		id,
		feature,
	};
}

const sensorFeature = {
	id: "sensor-1",
	type: "Feature",
	geometry: {
		type: "Point",
		coordinates: [10, 10],
	},
	properties: {},
} satisfies Feature;

const loadedState = {
	smartCity: {
		type: "xhr-json",
		url: "/smart-city.geojson",
		filters: [],
		data: {
			type: "FeatureCollection",
			features: [sensorFeature],
		},
		lastUpdate: 1,
		lastActionType: "DATA_LOADED",
	},
} satisfies FeatureSourcesState;

describe("FeatureSourcesController", () => {
	it("retains normalized sources and skips fingerprinting for repeated config", () => {
		const initial = controller.reduce(loadedState, {type: "initialize"});
		const fingerprint = vi.spyOn(
			featuresKey,
			"nextFeatureCollectionFeaturesKey",
		);
		try {
			const next = controller.reduce(initial, {
				type: ACTION_MERGE_CONFIG,
				path: [],
				value: {
					smartCity: {
						type: "xhr-json",
						url: "/smart-city.geojson",
						filters: [],
					},
				},
			});
			expect(next).toBe(initial);
			expect(next.smartCity?.data).toBe(initial.smartCity?.data);
			expect(next.smartCity?.featuresById).toBe(
				initial.smartCity?.featuresById,
			);
			expect(fingerprint).not.toHaveBeenCalled();
		} finally {
			fingerprint.mockRestore();
		}
	});

	it("retains data and indexes when config changes filters", () => {
		const initial = controller.reduce(loadedState, {type: "initialize"});
		const next = controller.reduce(initial, {
			type: ACTION_MERGE_CONFIG,
			path: ["smartCity"],
			value: {filters: ["tags"]},
		});
		expect(next.smartCity?.filters).toEqual(["tags"]);
		expect(next.smartCity?.data).toBe(initial.smartCity?.data);
		expect(next.smartCity?.featuresById).toBe(
			initial.smartCity?.featuresById,
		);
		expect(next.smartCity?.ids).toBe(initial.smartCity?.ids);
		expect(next.smartCity?.featuresKey).toBe(
			initial.smartCity?.featuresKey,
		);
	});

	it.each([{url: "/new.geojson"}, {type: "local"}])(
		"still invalidates loaded data when loader config changes: %o",
		(value) => {
			const initial = controller.reduce(loadedState, {
				type: "initialize",
			});
			const action = {path: ["smartCity"], value};
			expect(
				controller.reduce(initial, {
					type: ACTION_MERGE_CONFIG,
					...action,
				}),
			).toStrictEqual(
				controller.reduce(initial, {type: ACTION_MERGE, ...action}),
			);
			expect(
				controller.reduce(initial, {
					type: ACTION_MERGE_CONFIG,
					...action,
				}).smartCity?.data,
			).toBeNull();
		},
	);

	it("refreshes fingerprints and indexes for actual config data edits", () => {
		const initial = controller.reduce(loadedState, {type: "initialize"});
		const next = controller.reduce(initial, {
			type: ACTION_MERGE_CONFIG,
			path: ["smartCity"],
			value: {data: {features: [{properties: {free: 1}}]}},
		});
		expect(next.smartCity?.data?.features?.[0]?.properties).toEqual({
			free: 1,
		});
		expect(next.smartCity?.featuresKey).not.toBe(
			initial.smartCity?.featuresKey,
		);
		expect(next.smartCity?.featuresById?.["sensor-1"]).toBe(
			next.smartCity?.data?.features?.[0],
		);
		expect(initial.smartCity?.data?.features?.[0]?.properties).toEqual({});
	});

	it("normalizes config-only sources to full runtime state", () => {
		const state = controller.reduce(
			{},
			mergeAt(["smartCity"], {
				type: "xhr-json",
				url: "/smart-city.geojson",
			}),
		);

		expect(state.smartCity).toMatchObject({
			type: "xhr-json",
			url: "/smart-city.geojson",
			data: null,
			lastUpdate: null,
			lastActionType: null,
		});
	});

	it("keeps cached xhr-json data when non-loader config changes", () => {
		const state = controller.reduce(
			loadedState,
			mergeAt(["smartCity"], {
				filters: ["tagFilter"],
			}),
		);

		expect(state.smartCity?.data).toStrictEqual(loadedState.smartCity.data);
		expect(state.smartCity?.lastUpdate).toBe(1);
		expect(state.smartCity?.filters).toEqual(["tagFilter"]);
	});

	it("clears cached xhr-json data when the loader url changes", () => {
		const state = controller.reduce(
			loadedState,
			mergeAt(["smartCity"], {
				url: "/smart-city-v2.geojson",
			}),
		);

		expect(state.smartCity?.data).toBeNull();
		expect(state.smartCity?.url).toBe("/smart-city-v2.geojson");
	});

	it("normalizes feature data and indexes features by id", () => {
		const state = controller.reduce(
			{},
			mergeAt(["smartCity"], {
				type: "local",
				data: {
					features: [sensorFeature],
				},
			}),
		);

		expect(state.smartCity?.data?.type).toBe("FeatureCollection");
		expect(state.smartCity?.ids).toEqual(["sensor-1"]);
		expect(state.smartCity?.featuresKey).toBeDefined();
		expect(state.smartCity?.featuresById).toEqual({
			"sensor-1": sensorFeature,
		});
	});

	it.each(["constructor", "toString", "__proto__"])(
		"indexes %s as an own feature entry and keeps the first duplicate",
		(id) => {
			const first = {...sensorFeature, id};
			const duplicate = {...first, properties: {duplicate: true}};
			const data = {
				type: "FeatureCollection" as const,
				features: [first, duplicate],
			};
			const initial = controller.reduce(
				{smartCity: {...loadedState.smartCity, data}},
				{type: "initialize"},
			);
			const loaded = controller.reduce(loadedState, {
				type: LOAD_FEATURE_SOURCE_SUCCESS,
				id: "smartCity",
				data,
			});
			for (const state of [initial, loaded]) {
				const index = state.smartCity?.featuresById;
				expect(state.smartCity?.ids).toEqual([id, id]);
				expect(Object.hasOwn(index!, id)).toBe(true);
				expect(index?.[id]).toBe(first);
				expect(Object.keys(index!)).toEqual([id]);
				const roundTripped = JSON.parse(
					JSON.stringify(index),
				) as Record<string, Feature>;
				expect(roundTripped[id]).toEqual(first);
			}
		},
	);

	it("skips non-object feature entries when indexing loaded data", () => {
		const state = controller.reduce(loadedState, {
			type: LOAD_FEATURE_SOURCE_SUCCESS,
			id: "smartCity",
			data: {
				type: "FeatureCollection",
				features: [null, "sensor", sensorFeature],
			},
		});

		expect(state.smartCity?.ids).toEqual(["sensor-1"]);
		expect(state.smartCity?.featuresById).toEqual({
			"sensor-1": sensorFeature,
		});
		expect(state.smartCity?.isLoading).toBe(false);
	});

	it("does not throw on loaded data whose features is not an array", () => {
		const state = controller.reduce(loadedState, {
			type: LOAD_FEATURE_SOURCE_SUCCESS,
			id: "smartCity",
			data: {features: {}},
		});

		expect(state.smartCity?.ids).toBeUndefined();
		expect(state.smartCity?.featuresById).toBeUndefined();
	});

	it("recomputes the fingerprint when an uncontrolled merge changes crs", () => {
		const initial = controller.reduce(
			loadedState,
			mergeAt(["smartCity"], {type: "xhr-json"}),
		);
		const withCrs = controller.reduce(
			initial,
			mergeAt(["smartCity"], {
				data: {
					type: "FeatureCollection",
					features: [sensorFeature],
					crs: {type: "name", properties: {name: "EPSG:25832"}},
				},
			}),
		);

		expect(initial.smartCity?.featuresKey).toBeDefined();
		expect(withCrs.smartCity?.featuresKey).not.toBe(
			initial.smartCity?.featuresKey,
		);
		expect(withCrs.smartCity?.ids).toEqual(["sensor-1"]);
	});

	it("refreshes other fingerprints when a bulk merge also changes a loader url", () => {
		const initial = controller.reduce(
			{
				...loadedState,
				parking: {
					type: "local",
					data: {
						type: "FeatureCollection",
						features: [sensorFeature],
					},
					lastUpdate: 1,
					lastActionType: null,
				},
			},
			mergeAt(["smartCity"], {type: "xhr-json"}),
		);
		const next = controller.reduce(
			initial,
			mergeAt([], {
				smartCity: {url: "/smart-city-v2.geojson"},
				parking: {
					data: {
						type: "FeatureCollection",
						features: [sensorFeature],
						crs: {type: "name", properties: {name: "EPSG:25832"}},
					},
				},
			}),
		);

		expect(next.smartCity?.data).toBeNull();
		expect(next.smartCity?.url).toBe("/smart-city-v2.geojson");
		expect(next.parking?.featuresKey).toBeDefined();
		expect(next.parking?.featuresKey).not.toBe(
			initial.parking?.featuresKey,
		);
	});

	it("limits data history when historyLimit is configured", () => {
		const state: FeatureSourcesState = {
			editor: {
				type: "local",
				enableHistory: true,
				historyLimit: 2,
				data: {
					type: "FeatureCollection",
					features: [],
				},
				lastUpdate: 1,
				lastActionType: null,
			},
		};

		let nextState = state;
		for (const feature of [
			{...sensorFeature, id: "sensor-1"},
			{...sensorFeature, id: "sensor-2"},
			{...sensorFeature, id: "sensor-3"},
		]) {
			nextState = controller.reduce(
				nextState,
				addFeatureAction("editor", feature),
			);
		}

		expect(nextState.editor?.dataHistory?.past).toHaveLength(2);
		expect(
			nextState.editor?.dataHistory?.past.map((snapshot) =>
				snapshot.data?.features?.map((feature) => feature.id),
			),
		).toEqual([["sensor-1"], ["sensor-1", "sensor-2"]]);
	});

	it("ignores empty history and discards redo when an edit branches after undo", () => {
		const undo = {type: FEATURE_SOURCE_DATA_UNDO, id: "editor"};
		const redo = {type: FEATURE_SOURCE_DATA_REDO, id: "editor"};
		const initial: FeatureSourcesState = {
			editor: {
				type: "local",
				enableHistory: true,
				data: {features: [sensorFeature]},
				lastUpdate: null,
				lastActionType: null,
			},
		};
		const first = controller.reduce(initial, {type: "INIT"});
		expect(controller.reduce(first, undo)).toBe(first);
		expect(controller.reduce(first, redo)).toBe(first);
		const replaced = controller.reduce(first, {
			...addFeatureAction("editor", {...sensorFeature, id: "other"}),
			options: {replacePrevious: true},
		});
		expect(replaced.editor?.ids).toEqual(["other"]);
		const restored = controller.reduce(replaced, undo);
		expect(restored.editor?.ids).toEqual([sensorFeature.id]);
		expect(controller.reduce(restored, redo).editor?.ids).toEqual([
			"other",
		]);
		const branch = controller.reduce(
			restored,
			addFeatureAction("editor", {...sensorFeature, id: "next"}),
		);
		expect(branch.editor?.ids).toEqual([sensorFeature.id, "next"]);
		expect(controller.reduce(branch, redo)).toBe(branch);
	});

	it("recomputes fingerprint and indexes when undoing", () => {
		let state: FeatureSourcesState = {
			editor: {
				type: "local",
				enableHistory: true,
				data: {
					type: "FeatureCollection",
					features: [],
				},
				lastUpdate: 1,
				lastActionType: null,
			},
		};

		state = controller.reduce(
			state,
			addFeatureAction("editor", sensorFeature),
		);
		const afterAdd = state.editor;
		expect(afterAdd?.ids).toEqual(["sensor-1"]);
		expect(afterAdd?.featuresKey).toBeDefined();

		state = controller.reduce(state, {
			type: FEATURE_SOURCE_DATA_UNDO,
			id: "editor",
		});

		expect(state.editor?.data?.features).toEqual([]);
		expect(state.editor?.ids).toEqual([]);
		expect(state.editor?.featuresById).toBeUndefined();
		expect(state.editor?.featuresKey).not.toBe(afterAdd?.featuresKey);
	});
});

describe("feature-source normalization during reconfiguration", () => {
	it("preserves loaded sources and indexes when another source is added", () => {
		const initial = controller.reduce(loadedState, {type: "INIT"});
		const next = controller.reduce(
			initial,
			mergeAt(["newSource"], {type: "local"}),
		);
		expect(next.smartCity).toBe(initial.smartCity);
		expect(next.smartCity?.featuresById).toBe(
			initial.smartCity?.featuresById,
		);
		expect(next.newSource).toMatchObject({
			data: null,
			lastUpdate: null,
			lastActionType: null,
		});
		expect(initial.newSource).toBeUndefined();
		expect(controller.reduce(next, {type: "UNRELATED"})).toBe(next);
	});

	it("validates fresh sources from a serialized snapshot", () => {
		const initial = controller.reduce(loadedState, {type: "INIT"});
		const snapshot = JSON.parse(
			JSON.stringify(initial),
		) as FeatureSourcesState;
		snapshot.smartCity!.ids = ["stale-id"];
		const next = controller.reduce(snapshot, {type: "INIT"});
		expect(next.smartCity?.ids).toEqual(["sensor-1"]);
		expect(next.smartCity?.featuresById).toEqual({
			"sensor-1": sensorFeature,
		});
		expect(controller.reduce(initial, {type: "TIME_TRAVEL"})).toBe(initial);
	});

	it("repairs replaced indexes even after the old source was validated", () => {
		const initial = controller.reduce(loadedState, {type: "INIT"});
		const next = controller.reduce(initial, {
			type: ACTION_SET,
			path: ["smartCity", "ids"],
			value: ["stale-id"],
		});
		expect(next.smartCity?.ids).toEqual(["sensor-1"]);
		expect(initial.smartCity?.ids).toEqual(["sensor-1"]);
	});

	it("updates features and indexes after reconfiguration without changing other sources", () => {
		const initial = controller.reduce(loadedState, {type: "INIT"});
		const withOther = controller.reduce(
			initial,
			mergeAt(["other"], {type: "local"}),
		);
		const replacement = {...sensorFeature, properties: {name: "updated"}};
		const next = controller.reduce(withOther, {
			type: ACTION_SET,
			path: ["smartCity", "data"],
			value: {type: "FeatureCollection", features: [replacement]},
		});
		expect(next.smartCity?.featuresById?.["sensor-1"]).toBe(replacement);
		expect(next.smartCity?.featuresKey).not.toBe(
			initial.smartCity?.featuresKey,
		);
		expect(next.other).toBe(withOther.other);
	});
});
