import {
	createHeadlessMapsightStore,
	features,
	map,
	plain,
} from "@mapsight/ui-headless";
import {interactiveFeatures} from "@mapsight/ui-headless/config/map/layers";
import {createFeatureEditor} from "@mapsight/ui-headless/feature-editor";
import type {MapOptions} from "maplibre-gl";
import {expect, it, vi} from "vitest";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import {animate} from "@mapsight/core/lib/map/actions";
import type {MapState} from "@mapsight/core/lib/map/state";
import {viewZoomSelector} from "@mapsight/core/lib/map/state-selectors";
import type {Feature, State} from "@mapsight/core/types";

import {featureIdProperty} from "./feature-data";
import type {StyleDeclarations} from "./styles";
import {createMapLibreMap} from "./web";

const fakes = vi.hoisted(() => {
	type Listener = (event: unknown) => void;
	class FakeMap {
		layers = new Map<string, {id: string}>();
		sources = new Set<string>();
		listeners = new Map<string, Listener[]>();
		calls: string[] = [];
		constructor() {
			fakes.maps.push(this);
		}
		on(type: string, listener: Listener) {
			this.listeners.set(type, [
				...(this.listeners.get(type) ?? []),
				listener,
			]);
			return this;
		}
		fire(type: string, event: unknown = {}) {
			for (const listener of this.listeners.get(type) ?? [])
				listener(event);
		}
		addSource(id: string) {
			this.sources.add(id);
		}
		getSource(id: string) {
			return this.sources.has(id)
				? {setData: () => Promise.resolve()}
				: undefined;
		}
		removeSource(id: string) {
			this.sources.delete(id);
		}
		addLayer(layer: {id: string}) {
			this.calls.push("add " + layer.id);
			this.layers.set(layer.id, layer);
		}
		getLayer(id: string) {
			return this.layers.get(id);
		}
		removeLayer(id: string) {
			this.calls.push("remove " + id);
			this.layers.delete(id);
		}
		moveLayer() {}
		setFilter(id: string) {
			this.calls.push("filter " + id);
		}
		setLayoutProperty(id: string, key: string) {
			this.calls.push("layout " + id + " " + key);
		}
		setPaintProperty(id: string, key: string) {
			this.calls.push("paint " + id + " " + key);
		}
		setStyle() {}
		setMinZoom() {}
		setMaxZoom() {}
		getMaxZoom() {
			return 22;
		}
		setMaxBounds() {}
		eased: unknown[] = [];
		easeTo(options: unknown) {
			this.eased.push(options);
		}
		jumpTo() {}
		resize() {}
		getCenter() {
			return {lng: 0, lat: 0};
		}
		getZoom() {
			return 4;
		}
		getBearing() {
			return 0;
		}
		getContainer() {
			return {clientWidth: 400, clientHeight: 300};
		}
		canvas = {
			style: {},
			listeners: new Map<string, Listener[]>(),
			addEventListener(type: string, listener: Listener) {
				this.listeners.set(type, [
					...(this.listeners.get(type) ?? []),
					listener,
				]);
			},
			removeEventListener() {},
			focus() {},
		};
		pointer(type: string, pointerType: string) {
			for (const listener of this.canvas.listeners.get(type) ?? [])
				listener({pointerType});
		}
		getCanvas() {
			return this.canvas;
		}
		hits: unknown[] = [];
		queryRenderedFeatures() {
			return this.hits;
		}
		remove() {
			this.fire("remove");
		}
	}
	return {FakeMap, maps: [] as FakeMap[]};
});
vi.mock("maplibre-gl", () => ({Map: fakes.FakeMap}));

const places: Feature[] = ["a", "b"].map((id, index) => ({
	type: "Feature",
	id,
	properties: {},
	geometry: {type: "Point", coordinates: [index, index]},
}));

it("updates selection filters and layout in place without re-adding layers", () => {
	const {store} = createHeadlessMapsightStore({
		...features({places: plain({features: places})}),
		...map({sites: interactiveFeatures("places", true)}, {zoom: 5}),
	});
	const declarations: StyleDeclarations = (_env, props) => ({
		marker: {
			image: {type: {value: "icon"}},
			icon: {
				src: {value: props.state === "highlight" ? "big" : "small"},
				sizeX: {value: 10},
				sizeY: {value: 10},
			},
		},
	});
	const gl = createMapLibreMap(store, {} as MapOptions, {
		vectorStyle: {declarations},
	});
	const fake = fakes.maps.at(-1)!;
	fake.fire("style.load");
	expect(fake.calls.filter((call) => call.startsWith("add"))).not.toEqual([]);
	fake.calls.length = 0;
	store.dispatch(selectExclusively("featureSelections", "highlight", "a"));
	expect(fake.calls).toEqual(
		expect.arrayContaining([
			expect.stringMatching(/^filter .*:style:/),
			expect.stringMatching(/^layout .*:style:.* icon-image$/),
		]),
	);
	expect(fake.calls.filter((call) => /^(add|remove) /.test(call))).toEqual(
		[],
	);
	gl.remove();
});

it("places edit taps on clustered layers instead of expanding clusters", () => {
	const {store} = createHeadlessMapsightStore({
		...features({places: plain({features: places})}),
		...map(
			{
				sites: interactiveFeatures("places", true, {}, "features", {
					clusterFeatures: true,
				}),
			},
			{zoom: 5},
		),
	});
	const editor = createFeatureEditor(store, {
		layerId: "sites",
		mode: "DRAW_POINT",
		createId: () => "c",
	});
	const gl = createMapLibreMap(store, {} as MapOptions, {editor});
	const fake = fakes.maps.at(-1)!;
	fake.fire("style.load");
	const source = [...fake.sources].find((id) => id !== "mapsight-editor")!;
	fake.hits = [
		{
			source,
			properties: {cluster_id: 1, point_count: 2},
			geometry: {type: "Point", coordinates: [0.5, 0.5]},
		},
	];
	fake.fire("click", {
		point: {x: 10, y: 10},
		lngLat: {toArray: () => [3, 4]},
		originalEvent: {detail: 1},
	});
	const data = (store.getState().featureSources as FeatureSourcesState)
		.places!.data!.features!;
	expect(data.at(-1)).toMatchObject({
		id: "c",
		geometry: {type: "Point", coordinates: [3, 4]},
	});
	editor.dispose();
	gl.remove();
});

it("advances consecutive animated zoom dispatches before moveend", () => {
	const {store} = createHeadlessMapsightStore({
		...map({}, {center: [0, 0], zoom: 5, minZoom: 2, maxZoom: 12}),
	});
	const gl = createMapLibreMap(store, {} as MapOptions);
	const fake = fakes.maps.at(-1)!;
	const zoom = () => viewZoomSelector(store.getState().map as MapState) ?? 0;

	expect(zoom()).toBe(5);
	store.dispatch(animate("map", {zoom: zoom() + 1, duration: 200}));
	store.dispatch(animate("map", {zoom: zoom() + 1, duration: 200}));

	expect(fake.eased).toEqual([
		{zoom: 5, duration: 200},
		{zoom: 6, duration: 200},
	]);
	expect(zoom()).toBe(7);
	gl.remove();
});

it.each([
	{
		name: "the default setting",
		selections: undefined,
		tap: {select: ["a"], highlight: []},
		click: {select: ["a"], highlight: ["a"]},
	},
	{
		name: "different settings for mouse and touch",
		selections: {mousedown: "select", touch: "highlight"},
		tap: {select: [], highlight: ["a"]},
		click: {select: ["a"], highlight: []},
	},
	{
		name: "a touch setting only",
		selections: {touch: "select"},
		tap: {select: ["a"], highlight: []},
		click: {select: [], highlight: []},
	},
	{
		name: "a mouse setting only",
		selections: {mousedown: "select"},
		tap: {select: ["a"], highlight: []},
		click: {select: ["a"], highlight: []},
	},
])("tells taps from clicks with $name", ({selections, tap, click}) => {
	for (const pointerType of ["touch", "mouse"]) {
		const layer = interactiveFeatures("places", true);
		if (selections) layer.options!.selections = selections;
		const {store} = createHeadlessMapsightStore({
			...features({places: plain({features: places})}),
			...map({sites: layer}, {zoom: 5}),
		});
		const gl = createMapLibreMap(store, {} as MapOptions);
		const fake = fakes.maps.at(-1)!;
		fake.fire("style.load");
		fake.hits = [
			{
				source: [...fake.sources][0],
				properties: {[featureIdProperty]: "a"},
				geometry: {type: "Point", coordinates: [0, 0]},
			},
		];
		const event = {
			point: {x: 10, y: 10},
			lngLat: {toArray: () => [0, 0]},
			originalEvent: {detail: 1},
		};
		// Browsers send mousemove and click after the pointer events of a tap.
		if (pointerType === "mouse") fake.pointer("pointermove", pointerType);
		fake.pointer("pointerdown", pointerType);
		fake.fire("mousemove", event);
		fake.fire("click", event);

		const state = (store.getState() as State).featureSelections as Record<
			string,
			{features?: string[]} | undefined
		>;
		expect({
			select: state.select?.features ?? [],
			highlight: state.highlight?.features ?? [],
		}).toEqual(pointerType === "touch" ? tap : click);
		gl.remove();
	}
});
