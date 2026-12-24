import {expect, it, vi} from "vitest";

import {redo, setData, undo} from "@mapsight/core/lib/feature-sources/actions";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import {setLayerVisibility} from "@mapsight/core/lib/map/actions";
import type {Feature} from "@mapsight/core/types";

import {features as layer} from "./config/map/layers";
import {
	type EditorOptions,
	createFeatureEditor,
	createHeadlessMapsightStore,
	features,
	lonLatToWebMercator,
	map,
	plain,
} from "./runtime";

const point: Feature = {
	type: "Feature",
	id: "a",
	properties: {name: "Garden"},
	bbox: [5, 10, 5, 10],
	geometry: {type: "Point", coordinates: [5, 10, 100]},
};
const line: Feature = {
	...point,
	id: "b",
	geometry: {
		type: "LineString",
		coordinates: [
			[0, 0],
			[1, 1],
		],
	},
};
function setup(opts: Partial<EditorOptions> = {}, items = [point, line]) {
	const {store} = createHeadlessMapsightStore({
		...features({
			places: {...plain({features: items}), enableHistory: true},
		}),
		...map({sites: layer("places", true)}, {center: [0, 0], zoom: 9}),
	});
	const editor = createFeatureEditor(store, {layerId: "sites", ...opts});
	const source = () =>
		(store.getState().featureSources as FeatureSourcesState).places!;
	const list = () => source().data!.features!;
	return {editor, store, source, list};
}

it("keeps a sketch out of history and closes a polygon once", () => {
	const {editor, list, source} = setup({
		createId: () => "parcel",
		properties: {label: "Land"},
	});
	expect(editor.tap([1, 1])).toBe(false);
	editor.setMode("DRAW_POLYGON");
	editor.tap([0, 0]);
	editor.tap([1, 0]);
	expect(editor.finish()).toBe(false);
	editor.tap([1, 1]);
	expect(editor.undo()).toBe(true);
	expect(editor.getSnapshot().canFinish).toBe(false);
	editor.tap([0, 1]);
	expect(list()).toHaveLength(2);
	expect(editor.tap([0, 0], {handle: 0})).toBe(true);
	expect(list()[2]).toMatchObject({
		id: "parcel",
		properties: {label: "Land"},
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[0, 0],
					[1, 0],
					[0, 1],
					[0, 0],
				],
			],
		},
	});
	expect(source().dataHistory?.past).toHaveLength(1);
	expect(editor.undo()).toBe(true);
	expect(list()).toEqual([point, line]);
	expect(editor.redo()).toBe(true);
	expect(list()).toHaveLength(3);
	editor.undo();
	editor.setMode("DRAW_LINESTRING");
	editor.tap([0, 0]);
	editor.tap([1, 2]);
	expect(editor.finish()).toBe(true);
	expect(editor.redo()).toBe(false);
	expect(list()[2]?.geometry.type).toBe("LineString");
});
it("replaces a single input atomically, rejects duplicate IDs and guards empty history", () => {
	const {store, editor, list, source} = setup({
		mode: "DRAW_POINT",
		replacePrevious: true,
		createId: () => "a",
	});
	store.dispatch(undo("featureSources", "places"));
	store.dispatch(redo("featureSources", "places"));
	expect(list()).toEqual([point, line]);
	expect(editor.tap([NaN, 3])).toBe(false);
	editor.tap([2, 4]);
	expect(source().dataHistory?.past).toHaveLength(1);
	expect(list()).toHaveLength(1);
	expect(list()[0]?.geometry).toEqual({type: "Point", coordinates: [2, 4]});
	editor.undo();
	expect(list()).toEqual([point, line]);
	expect(editor.undo()).toBe(false);
	expect(
		setup({mode: "DRAW_POINT", createId: () => "b"}).editor.tap([1, 2]),
	).toBe(false);
});
it("previews a point drag without touching the store and preserves metadata and height", () => {
	const {editor, list, source} = setup({mode: "MODIFY"});
	expect(editor.begin([5, 10], {featureId: "a"})).toBe(true);
	editor.move([7, 10]);
	editor.move([6, 9]);
	expect(editor.getSnapshot().geometry).toMatchObject({
		coordinates: [6, 9, 100],
	});
	expect(list()[0]).toEqual(point);
	editor.tap([7, 11]);
	expect(source().dataHistory?.past).toHaveLength(1);
	expect(list()[0]).toEqual({
		id: "a",
		type: "Feature",
		properties: point.properties,
		geometry: {type: "Point", coordinates: [7, 11, 100]},
	});
	editor.undo();
	editor.tap([5, 10], {featureId: "a"});
	expect(editor.remove()).toBe(true);
	expect(list()).toEqual([line]);
});
it("inserts and removes vertices without collapsing a line", () => {
	const {editor, list} = setup({mode: "MODIFY"});
	function pick(handle: number) {
		editor.tap([0, 0], {featureId: "b"});
		editor.tap([0.5, 0.5], {handle});
	}
	pick(0);
	expect(editor.remove()).toBe(false);
	editor.cancel();
	pick(1);
	editor.tap([0.3, 1]);
	expect(list()[1]?.geometry).toMatchObject({
		coordinates: [
			[0, 0],
			[0.3, 1],
			[1, 1],
		],
	});
	pick(2);
	expect(editor.remove()).toBe(true);
	expect(list()[1]?.geometry).toEqual(line.geometry);
});
it("edits a hole in a multipart shape and translates all rings in projected space", () => {
	const outer = [
		[0, 0],
		[4, 0],
		[4, 4],
		[0, 4],
		[0, 0],
	];
	const hole = [
		[1, 1],
		[1, 2],
		[2, 1],
		[1, 1],
	];
	const {editor, list} = setup({mode: "MODIFY"}, [
		{
			...point,
			geometry: {type: "MultiPolygon", coordinates: [[outer, hole]]},
		},
	]);
	editor.tap([1, 1], {featureId: "a"});
	const handle = editor
		.getSnapshot()
		.handles.findIndex((h) => h.part === 1 && h.index === 0);
	editor.tap([1, 1], {handle});
	editor.tap([0.5, 1]);
	expect(list()[0]?.geometry).toMatchObject({
		coordinates: [
			[
				outer,
				[
					[0.5, 1],
					[1, 2],
					[2, 1],
					[0.5, 1],
				],
			],
		],
	});
	editor.setMode("TRANSLATE");
	editor.tap([0, 0], {featureId: "a"});
	editor.tap([10, 60]);
	const shape = list()[0]!.geometry;
	if (shape.type !== "MultiPolygon") throw Error("missing polygon");
	const [lon, lat] = shape.coordinates[0]![1]![0]!;
	expect(lon).toBeCloseTo(10.5);
	expect(lonLatToWebMercator(lon!, lat!)[1]).toBeCloseTo(
		lonLatToWebMercator(0, 60)[1] + lonLatToWebMercator(0, 1)[1],
	);
});
it("drops stale edits on source refresh, visibility changes and disposal", () => {
	const {editor, store, list} = setup({mode: "TRANSLATE"});
	editor.begin([5, 10], {featureId: "a"});
	store.dispatch(setData("featureSources", "places", {features: [line]}));
	expect(editor.move([2, 3])).toBe(false);
	editor.tap([1, 2]);
	expect(list()).toEqual([line]);
	editor.setMode("DRAW_LINESTRING");
	editor.tap([1, 1]);
	store.dispatch(setLayerVisibility("map", "sites", false));
	expect(editor.getSnapshot()).toMatchObject({active: false, handles: []});
	store.dispatch(setLayerVisibility("map", "sites", true));
	expect(editor.getSnapshot().active).toBe(true);
	const listener = vi.fn();
	editor.subscribe(listener);
	editor.dispose();
	listener.mockClear();
	store.dispatch(setData("featureSources", "places", {features: [point]}));
	expect(editor.tap([0, 0])).toBe(false);
	expect(listener).not.toHaveBeenCalled();
});

it("ignores Delete while a midpoint is picked instead of adding an empty edit", () => {
	const {editor, source} = setup({mode: "MODIFY"});
	expect(editor.begin([0.5, 0.5], {featureId: "b"})).toBe(true);
	const midpoint = editor
		.getSnapshot()
		.handles.findIndex((handle) => handle.kind === "midpoint");
	expect(midpoint).toBeGreaterThan(-1);
	expect(editor.begin([0.5, 0.5], {handle: midpoint})).toBe(true);
	const history = source().dataHistory?.past.length ?? 0;
	expect(editor.remove()).toBe(false);
	expect(source().dataHistory?.past.length ?? 0).toBe(history);
});
