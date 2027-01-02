import {afterEach, describe, expect, it, vi} from "vitest";

import {set} from "@mapsight/core/lib/base/actions";
import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import type {FeatureSelectionsState} from "@mapsight/core/lib/feature-selections/selectors";
import {setData} from "@mapsight/core/lib/feature-sources/actions";
import {
	animate,
	fitMapViewToLayerFeature,
	fitMapViewToLayerSourceExtent,
	removeLayer,
	setLayerVisibility,
	setViewCenter,
	updateMapSize,
} from "@mapsight/core/lib/map/actions";
import type {Feature, State} from "@mapsight/core/types";

import {interactiveFeatures, osm} from "./config/map/layers";
import {
	type MapRenderer,
	type RenderLayer,
	bindMapRenderer,
	createHeadlessMapsightStore,
	features,
	lonLatToWebMercator,
	map,
	plain,
	setTagVisible,
	withFilter,
	xhrJson,
} from "./index";

const point: Feature = {
	type: "Feature",
	id: "a",
	geometry: {type: "Point", coordinates: [1, 2]},
	properties: {tagGroups: {category: {tags: ["park"]}}},
};
const route: Feature = {
	type: "Feature",
	id: "b",
	geometry: {
		type: "GeometryCollection",
		geometries: [
			{
				type: "LineString",
				coordinates: [
					[2, 1],
					[5, 7],
				],
			},
			{type: "Point", coordinates: [-1, 4]},
		],
	},
	properties: {},
};
function setup() {
	const {store} = createHeadlessMapsightStore({
		...features({
			places: withFilter(plain({features: [point, route]}), "tagFilter"),
		}),
		...map(
			{markers: interactiveFeatures("places", true)},
			{zoom: 4, center: [0, 0], maxZoom: 12},
		),
	});
	const render = vi.fn<(layers: readonly RenderLayer[]) => void>();
	const view = vi.fn<MapRenderer["view"]>();
	const command = vi.fn<MapRenderer["command"]>();
	const binding = bindMapRenderer(store, {render, view, command});
	return {store, render, view, command, binding};
}
afterEach(() => vi.unstubAllGlobals());

describe("bindMapRenderer", () => {
	it("accepts synchronous camera feedback after reduction without echoing or replacing constraints", () => {
		const {store, render, view, command, binding} = setup();
		command.mockImplementation(() =>
			binding.reportView({zoom: 6, center: [2, 3]}),
		);
		store.dispatch(animate("map", {zoom: 6, duration: 0}));
		expect(command).toHaveBeenCalledWith({
			type: "animate",
			options: {zoom: 6, duration: 0},
		});
		expect(store.getState().map?.view).toMatchObject({
			zoom: 6,
			center: [2, 3],
			maxZoom: 12,
		});
		expect(view).toHaveBeenCalledTimes(1);
		store.dispatch(setViewCenter("map", [4, 5]));
		expect(view).toHaveBeenCalledTimes(2);
		expect(render).toHaveBeenCalledTimes(1);
		binding.reportSize([640, 480]);
		expect(store.getState().map?.size).toEqual([640, 480]);
		store.dispatch(updateMapSize("map"));
		expect(command).toHaveBeenLastCalledWith({type: "resize"});
		binding.dispose();
		binding.dispose();
		store.dispatch(animate("map", {zoom: 7}));
		store.dispatch(setViewCenter("map", [0, 0]));
		store.dispatch(removeLayer("map", "markers"));
		binding.reportSize([1, 1]);
		expect(store.getState().map?.size).toEqual([640, 480]);
		expect(command).toHaveBeenCalledTimes(2);
		expect(view).toHaveBeenCalledTimes(2);
		expect(render).toHaveBeenCalledTimes(1);
	});
	it("fits filtered sources, individual geometries and explicit bounds", () => {
		const {store, command, binding} = setup();
		store.dispatch(
			fitMapViewToLayerFeature("map", "markers", "b", {maxZoom: 9}),
		);
		expect(command).toHaveBeenCalledWith({
			type: "fit",
			bounds: [
				...lonLatToWebMercator(-1, 1),
				...lonLatToWebMercator(5, 7),
			],
			options: {maxZoom: 9},
		});
		store.dispatch(setTagVisible("places", "category", "park", true));
		store.dispatch(fitMapViewToLayerSourceExtent("map", "markers"));
		const center = lonLatToWebMercator(1, 2);
		expect(command).toHaveBeenLastCalledWith({
			type: "fit",
			bounds: [...center, ...center],
			options: {},
		});
		store.dispatch(fitMapViewToLayerFeature("map", "markers", "b"));
		expect(command).toHaveBeenCalledTimes(2);
		store.dispatch(
			animate("map", {bounds: [0, 1, 2, 3], padding: [1, 2, 3, 4]}),
		);
		expect(command.mock.lastCall?.[0]).toMatchObject({
			type: "fit",
			bounds: [0, 1, 2, 3],
			options: {padding: [1, 2, 3, 4]},
		});
		binding.dispose();
	});
	it("fits layers hidden by zoom limits or visibility from loaded data", () => {
		const {store, command, binding} = setup();
		store.dispatch(
			set(["map", "layers", "markers", "options", "minZoom"], 8),
		);
		expect(store.getState().map?.visibleLayers).toEqual([]);
		store.dispatch(fitMapViewToLayerFeature("map", "markers", "a"));
		const center = lonLatToWebMercator(1, 2);
		expect(command).toHaveBeenLastCalledWith({
			type: "fit",
			bounds: [...center, ...center],
			options: {},
		});
		store.dispatch(setLayerVisibility("map", "markers", false));
		store.dispatch(fitMapViewToLayerSourceExtent("map", "markers"));
		expect(command).toHaveBeenLastCalledWith({
			type: "fit",
			bounds: [
				...lonLatToWebMercator(-1, 1),
				...lonLatToWebMercator(5, 7),
			],
			options: {},
		});
		store.dispatch(fitMapViewToLayerSourceExtent("map", "missing"));
		expect(command).toHaveBeenCalledTimes(2);
		binding.dispose();
	});
	it("routes hits through layer selections and rejects stale, disabled and removed features", () => {
		const {store, render, binding} = setup();
		expect(binding.interact("markers", "touch", "a")).toBe(true);
		expect(
			render.mock.lastCall?.[0][0]?.selections?.select?.features,
		).toEqual(["a"]);
		expect(binding.interact("markers", "mouseover", "a")).toBe(true);
		expect(binding.interact("markers", "mouseover")).toBe(true);
		expect(
			render.mock.lastCall?.[0][0]?.selections?.highlight?.features,
		).toEqual([]);
		store.dispatch(selectExclusively("featureSelections", "select", "b"));
		expect(
			render.mock.lastCall?.[0][0]?.selections?.select?.features,
		).toEqual(["b"]);
		store.dispatch(
			setData("featureSources", "places", {
				features: [{...point, properties: {selectable: false}}],
			}),
		);
		expect(binding.interact("markers", "mousedown", "a")).toBe(false);
		expect(binding.interact("markers", "mousedown", "b")).toBe(false);
		store.dispatch(removeLayer("map", "markers"));
		expect(render.mock.lastCall?.[0]).toEqual([]);
		expect(binding.interact("markers", "mousedown", "a")).toBe(false);
		binding.dispose();
	});
	it("takes its hover back when the layer or the map goes away", () => {
		const highlighted = (store: ReturnType<typeof setup>["store"]) =>
			(
				(store.getState() as State)
					.featureSelections as FeatureSelectionsState
			).highlight?.features ?? [];

		const hidden = setup();
		hidden.binding.interact("markers", "mouseover", "a");
		expect(highlighted(hidden.store)).toEqual(["a"]);
		hidden.store.dispatch(setLayerVisibility("map", "markers", false));
		expect(highlighted(hidden.store)).toEqual([]);

		const removed = setup();
		removed.binding.interact("markers", "mouseover", "a");
		removed.binding.dispose();
		expect(highlighted(removed.store)).toEqual([]);

		// A list highlighted another feature in the meantime.
		const changed = setup();
		changed.binding.interact("markers", "mouseover", "a");
		changed.store.dispatch(
			selectExclusively("featureSelections", "highlight", "b"),
		);
		changed.binding.dispose();
		expect(highlighted(changed.store)).toEqual(["b"]);
	});

	it("applies zoom, resolution and extent limits with implicit visibility", () => {
		const {store, binding} = setup();
		store.dispatch(
			set(["map", "layers"], {
				min: {type: "TileLayer", options: {minZoom: 4}},
				max: {type: "TileLayer", options: {maxZoom: 4}},
				near: {type: "TileLayer", options: {maxResolution: 10}},
				far: {
					type: "TileLayer",
					options: {extent: [600, 600, 700, 700]},
				},
				tiles: osm("https://example.invalid/{z}/{x}/{y}", true),
			}),
		);
		binding.reportSize([100, 100]);
		const zoom0 = (2 * Math.PI * 6378137) / 256;
		const center = [-1e6, -1e6];
		binding.reportView({center, zoom: 4, resolution: zoom0 / 2 ** 4});
		expect(store.getState().map?.visibleLayers).toEqual(["max", "tiles"]);
		// The stored zoom is rounded; limits use the exact resolution zoom.
		binding.reportView({center, zoom: 4, resolution: zoom0 / 2 ** 4.3});
		expect(store.getState().map?.visibleLayers).toEqual(["min", "tiles"]);
		binding.reportView({center: [610, 610], zoom: 5, resolution: 5});
		expect(store.getState().map?.visibleLayers).toEqual([
			"min",
			"near",
			"far",
			"tiles",
		]);
		binding.dispose();
	});
	it("loads only visible remote sources and shares in-flight requests", async () => {
		const fetch = vi.fn(() =>
			Promise.resolve(
				Response.json({type: "FeatureCollection", features: [point]}),
			),
		);
		vi.stubGlobal("fetch", fetch);
		const {store} = createHeadlessMapsightStore({
			...features({places: xhrJson("https://example.invalid/places")}),
			...map(
				{
					one: interactiveFeatures("places"),
					two: interactiveFeatures("places"),
				},
				{},
			),
		});
		const render = vi.fn<MapRenderer["render"]>();
		const binding = bindMapRenderer(store, {
			render,
			view: vi.fn(),
			command: vi.fn(),
		});
		expect(fetch).not.toHaveBeenCalled();
		store.dispatch(setLayerVisibility("map", "one", true));
		store.dispatch(setLayerVisibility("map", "two", true));
		await vi.waitFor(() =>
			expect(render.mock.lastCall?.[0][1]?.features).toEqual([point]),
		);
		expect(fetch).toHaveBeenCalledTimes(1);
		binding.dispose();
	});
});
