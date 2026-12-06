import {describe, expect, it} from "vitest";

import {sanitizeRehydratedState} from "./sanitize-rehydrated-state";
import {
	extractSnapshotDeletions,
	markServerSnapshot,
} from "./snapshot-deletions";

const SNAPSHOT_KEY = "__mapsightSsrSnapshot";

function deletedPathsOf(snapshot: unknown) {
	return (snapshot as Record<string, {deletedPaths: string[][]}>)[
		SNAPSHOT_KEY
	]?.deletedPaths;
}

describe("extractSnapshotDeletions", () => {
	it("removes a recognized marker and returns its valid paths", () => {
		const state: Record<string, unknown> = {
			map: {},
			[SNAPSHOT_KEY]: {
				version: 1,
				deletedPaths: [["map", "layers", "a"], ["map"], [1, 2]],
			},
		};

		expect(extractSnapshotDeletions(state)).toEqual([
			["map", "layers", "a"],
		]);
		expect(state).toEqual({map: {}});
	});

	it.each([
		["a newer version", {version: 2, deletedPaths: []}],
		["missing paths", {version: 1}],
		["a non-object marker", "snapshot"],
		["a null marker", null],
	])("removes a marker with %s without returning paths", (_, marker) => {
		const state: Record<string, unknown> = {
			map: {},
			[SNAPSHOT_KEY]: marker,
		};

		expect(extractSnapshotDeletions(state)).toBeUndefined();
		expect(state).toEqual({map: {}});
	});

	it("keeps the state of a legacy snapshot without a marker", () => {
		const state: Record<string, unknown> = {map: {}};

		expect(extractSnapshotDeletions(state)).toBeUndefined();
		expect(state).toEqual({map: {}});
	});

	it("keeps an unrecognized marker out of the sanitized state", () => {
		const result = sanitizeRehydratedState({
			map: {},
			[SNAPSHOT_KEY]: {version: 2, deletedPaths: [["map", "view"]]},
		});

		expect(result.state).toEqual({map: {}});
		expect(result.deletedPaths).toBeUndefined();
	});
});

describe("markServerSnapshot", () => {
	it("lists object keys deleted on the server", () => {
		const initial = {map: {layers: {a: {}, b: {}}}};
		const current = {map: {layers: {b: initial.map.layers.b}}};

		expect(
			deletedPathsOf(markServerSnapshot({}, initial, current)),
		).toEqual([["map", "layers", "a"]]);
	});

	it("does not diff feature arrays element by element", () => {
		const first = {
			type: "Feature",
			id: "first",
			properties: {title: "first", note: "only here"},
		};
		const second = {
			type: "Feature",
			id: "second",
			properties: {title: "second"},
		};
		const source = (features: unknown[]) => ({
			type: "local",
			data: {type: "FeatureCollection", features},
		});
		const initial = {featureSources: {places: source([first, second])}};
		const current = {featureSources: {places: source([second])}};

		expect(
			deletedPathsOf(markServerSnapshot({}, initial, current)),
		).toEqual([]);
	});

	it("still diffs the elements of other arrays by index", () => {
		const initial = {app: {items: [{a: 1, b: 2}]}};
		const current = {app: {items: [{a: 1}]}};

		expect(
			deletedPathsOf(markServerSnapshot({}, initial, current)),
		).toEqual([["app", "items", "0", "b"]]);
	});
});
