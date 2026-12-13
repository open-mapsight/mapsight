import {type ReactElement, act, createElement} from "react";
import {Provider} from "react-redux";

import {featureIdProperty} from "@mapsight/maplibre";
import {
	type MapsightUiFeature,
	createFeatureEditor,
	createHeadlessMapsightStore,
	featureList,
	features,
	filterListQuery,
	map,
	plain,
	selectSelectionFeatureIdsSelector,
	setListPage,
} from "@mapsight/ui-headless";
import {
	interactiveFeatures,
	osm,
} from "@mapsight/ui-headless/config/map/layers";
import {type Root, createRoot} from "test-renderer";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {animate, setLayerVisibility} from "@mapsight/core/lib/map/actions";
import type {Feature} from "@mapsight/core/types";

import {renderRow} from "./feature-row";
import {MapsightFeatureList, MapsightMap} from "./index";

vi.mock("@maplibre/maplibre-react-native", () => ({
	Map: "Map",
	Camera: "Camera",
	GeoJSONSource: "GeoJSONSource",
	Layer: "Layer",
	RasterSource: "RasterSource",
}));
vi.mock("react-native", () => ({
	Pressable: "Pressable",
	StyleSheet: {create: (styles: unknown) => styles},
	Text: "Text",
	FlatList({
		data,
		renderItem,
		ListEmptyComponent,
	}: {
		data: MapsightUiFeature[];
		renderItem: (row: {
			item: MapsightUiFeature;
			index: number;
		}) => ReactElement;
		ListEmptyComponent?: ReactElement;
	}) {
		return createElement(
			"FlatList",
			{},
			...(data.length
				? data.map((item, index) => renderItem({item, index}))
				: [ListEmptyComponent]),
		);
	},
}));

const places: Feature[] = ["Park", "Garden", "Station"].map((name, index) => ({
	type: "Feature",
	id: String(index),
	properties: {name, selectable: index !== 2},
	geometry: {type: "Point", coordinates: [index, index]},
}));

function setup(paginate = false, list: Record<string, unknown> = {}) {
	return createHeadlessMapsightStore(
		{
			...features({places: plain({features: places})}),
			...map(
				{
					base: osm(
						"https://tiles.example.invalid/{z}/{x}/{-y}",
						true,
					),
					poi: interactiveFeatures("places", true, {}, "features", {
						clusterFeatures: true,
						clusterFeaturesOptions: {distance: 28},
					}),
				},
				{center: [0, 0], zoom: 8, maxZoom: 19},
			),
			...featureList("places", true),
		},
		{
			uiState: {
				list: {
					deselectOnClick: true,
					paginationControl: paginate,
					itemsPerPage: 1,
					...list,
				},
			},
		},
	).store;
}

const update = (operation: () => void) =>
	act(() => {
		operation();
		return Promise.resolve();
	});

let root: Root;
const setStop = vi.fn((_stop: unknown) => Promise.resolve());
const getClusterExpansionZoom = vi.fn((_id: number) => Promise.resolve(12));

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	root = createRoot({
		createRefValue: ({type}) =>
			type === "Camera" ? {setStop} : {getClusterExpansionZoom},
	});
});
afterEach(async () => {
	await update(() => root.unmount());
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

const all = (type: string) =>
	root.container.queryAll((node) => node.type === type);
function emit(type: string, event: string, nativeEvent?: unknown, index = 0) {
	const listener: unknown = all(type)[index]?.props[event];
	if (typeof listener !== "function")
		throw new Error("Missing " + type + " " + event);
	const stopPropagation = vi.fn();
	(listener as (event: unknown) => void)({nativeEvent, stopPropagation});
	return stopPropagation;
}

it("retains the initial view until native load, reports gestures without echo and detaches", async () => {
	const store = setup();
	const changed = vi.fn();
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap onRegionDidChange={changed} />
			</Provider>,
		),
	);
	expect(all("Camera")[0]?.props.maxZoom).toBe(18);
	expect(all("Camera")[0]?.props.initialViewState).toMatchObject({
		center: [0, 0],
		zoom: 7,
	});
	expect(all("RasterSource")[0]?.props).toMatchObject({
		scheme: "tms",
		tileSize: 256,
	});
	expect(all("GeoJSONSource")[0]?.props).toMatchObject({
		cluster: true,
		clusterRadius: 28,
	});
	await update(() => {
		emit("Map", "onLayout", {layout: {width: 350, height: 640}});
		store.dispatch(animate("map", {zoom: 10, duration: 42}));
	});
	expect(store.getState().map).toMatchObject({size: [350, 640]});
	expect(setStop).not.toHaveBeenCalled();
	await update(() => {
		emit("Map", "onDidFinishLoadingMap");
	});
	expect(setStop).toHaveBeenCalledWith(
		expect.objectContaining({center: [0, 0], zoom: 9, duration: 42}),
	);
	await update(() => {
		emit("Map", "onRegionDidChange", {
			center: [0, 0],
			zoom: 4,
			bearing: 90,
		});
	});
	expect(changed).toHaveBeenCalledOnce();
	expect(store.getState().map).toMatchObject({
		view: {zoom: 5, rotation: -Math.PI / 2},
	});
	expect(setStop).toHaveBeenCalledOnce();
	await update(() => {
		store.dispatch(setLayerVisibility("map", "poi", false));
	});
	expect(all("GeoJSONSource")).toHaveLength(0);
	await update(() => root.render(<></>));
	store.dispatch(animate("map", {zoom: 3}));
	expect(setStop).toHaveBeenCalledOnce();
});

it("propagates selections between native sources and accessible rows in both directions", async () => {
	const store = setup();
	const onSelect = vi.fn();
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap />
				<MapsightFeatureList onSelect={onSelect} sort={false} />
			</Provider>,
		),
	);
	const data: unknown = all("GeoJSONSource")[0]?.props.data;
	expect(all("Text")[0]?.children).toEqual(["Park"]);
	await update(() => {
		const stop = emit("GeoJSONSource", "onPress", {
			features: [{properties: {[featureIdProperty]: "0"}}],
		});
		expect(stop).toHaveBeenCalledOnce();
	});
	expect(all("Pressable")[0]?.props.accessibilityState).toMatchObject({
		selected: true,
	});
	expect(all("Text")[0]?.props.style).toMatchObject({fontWeight: "bold"});
	expect(all("GeoJSONSource")[0]?.props.data).toBe(data);
	await update(() => {
		emit("Pressable", "onPress", undefined, 1);
	});
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual(["1"]);
	expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({id: "1"}));
	await update(() => {
		emit("Pressable", "onPress", undefined, 1);
	});
	expect(onSelect).toHaveBeenLastCalledWith(null);
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual([]);
	expect(all("Pressable")[2]?.props.disabled).toBe(true);
	await update(() => {
		emit("Pressable", "onPress", undefined, 2);
		expect(
			emit("GeoJSONSource", "onPress", {
				features: [{properties: {[featureIdProperty]: "2"}}],
			}),
		).not.toHaveBeenCalled();
	});
	expect(onSelect).toHaveBeenCalledTimes(2);
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual([]);
});

it("expands clusters at the tapped point and surfaces native errors", async () => {
	const store = setup();
	const onError = vi.fn();
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap onCommandError={onError} />
			</Provider>,
		),
	);
	const press = () =>
		emit("GeoJSONSource", "onPress", {
			features: [
				{
					geometry: {type: "Point", coordinates: [1, 2]},
					properties: {cluster_id: 5},
				},
			],
		});
	await update(() => {
		emit("Map", "onDidFinishLoadingMap");
		press();
	});
	expect(getClusterExpansionZoom).toHaveBeenCalledWith(5);
	expect(setStop).toHaveBeenLastCalledWith({
		center: [1, 2],
		zoom: 12,
		duration: 300,
	});
	const error = new Error("Unavailable");
	getClusterExpansionZoom.mockRejectedValueOnce(error);
	await update(() => {
		press();
	});
	expect(onError).toHaveBeenCalledWith(error);
});

it("applies pagination and text filtering to a list without a mounted map", async () => {
	const store = setup(true);
	const empty = vi.fn(() => null);
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightFeatureList renderEmpty={empty} sort={false} />
			</Provider>,
		),
	);
	expect(all("Pressable")).toHaveLength(1);
	await update(() => {
		store.dispatch(setListPage(1));
	});
	expect(all("Text")[0]?.children).toEqual(["Garden"]);
	await update(() => {
		store.dispatch(setListPage(0));
		store.dispatch(filterListQuery("station"));
	});
	expect(all("Text")[0]?.children).toEqual(["Station"]);
	await update(() => {
		store.dispatch(filterListQuery("missing"));
	});
	expect(all("Pressable")).toHaveLength(0);
	expect(empty).toHaveBeenLastCalledWith("ok");
});

it("lets hosts replace or remove row styles while retaining selection and accessibility", async () => {
	const store = setup();
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightFeatureList
					sort={false}
					rowStyles={({selected, disabled}) => ({
						container: {opacity: disabled ? 0.4 : 1},
						label: {color: selected ? "red" : "blue"},
					})}
				/>
			</Provider>,
		),
	);
	expect(all("Pressable")[2]?.props.style).toEqual({opacity: 0.4});
	expect(all("Text")[0]?.props.style).toEqual({color: "blue"});
	await update(() => {
		emit("Pressable", "onPress");
	});
	expect(all("Text")[0]?.props.style).toEqual({color: "red"});
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightFeatureList sort={false} rowStyles={{}} />
			</Provider>,
		),
	);
	expect(all("Pressable")[0]?.props.style).toBeUndefined();
	expect(all("Text")[0]?.props.style).toBeUndefined();
	expect(all("Pressable")[0]?.props.accessibilityState).toMatchObject({
		selected: true,
	});
});

it("routes map, source and handle taps to one editor and returns control to the host", async () => {
	const store = setup();
	const editor = createFeatureEditor(store, {
		layerId: "poi",
		mode: "DRAW_LINESTRING",
		createId: () => "path",
	});
	const onPress = vi.fn();
	const data = () =>
		(all("GeoJSONSource")[0]?.props.data as {features: Feature[]}).features;
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap onPress={onPress} options={{editor}} />
			</Provider>,
		),
	);
	await update(() => {
		emit("Map", "onPress", {lngLat: [3, 4]});
	});
	expect(all("GeoJSONSource")[1]?.props.id).toBe("mapsight-editor");
	expect(data()).toHaveLength(3);
	await update(() => {
		emit("Map", "onPress", {lngLat: [5, 6]});
		editor.finish();
		editor.setMode("MODIFY");
	});
	expect(data()[3]?.geometry).toEqual({
		type: "LineString",
		coordinates: [
			[3, 4],
			[5, 6],
		],
	});
	expect(all("GeoJSONSource")).toHaveLength(1);
	await update(() => {
		expect(
			emit("GeoJSONSource", "onPress", {
				lngLat: [3, 4],
				features: [{properties: {[featureIdProperty]: "path"}}],
			}),
		).toHaveBeenCalledOnce();
	});
	const handles = (
		all("GeoJSONSource")[1]?.props.data as {features: Feature[]}
	).features;
	const midpoint = handles.find((f) => f.properties.kind === "midpoint")!;
	await update(() => {
		expect(
			emit(
				"GeoJSONSource",
				"onPress",
				{lngLat: [4, 5], features: [midpoint]},
				1,
			),
		).toHaveBeenCalledOnce();
		emit("Map", "onPress", {lngLat: [4, 7]});
	});
	expect(data()[3]?.geometry).toEqual({
		type: "LineString",
		coordinates: [
			[3, 4],
			[4, 7],
			[5, 6],
		],
	});
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual([]);
	expect(onPress).not.toHaveBeenCalled();
	await update(() => {
		editor.setMode("NAVIGATE");
		emit("Map", "onPress", {lngLat: [0, 0]});
		editor.dispose();
	});
	expect(onPress).toHaveBeenCalledOnce();
});

it("labels rows with the first non-empty list name or name, then the id", () => {
	const label = (properties: Record<string, unknown>) => {
		const row = renderRow({
			item: {...places[0], properties} as MapsightUiFeature,
			index: 0,
			selected: false,
			disabled: false,
			onPress: () => undefined,
		});
		const text = (row.props as {children: ReactElement}).children;
		return (text.props as {children: unknown}).children;
	};
	expect(label({listName: "City Park", name: "Park"})).toBe("City Park");
	expect(label({listName: "", name: "Park"})).toBe("Park");
	expect(label({listName: {de: "Stadtpark"}, name: "Park"})).toBe("Park");
	expect(label({listName: " ", name: 7})).toBe(7);
	expect(label({})).toBe("0");
});

it("keeps native layers in catalog order and clears map selections on empty taps", async () => {
	const store = setup();
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap />
			</Provider>,
		),
	);
	const order = () =>
		all("Layer").map((layer) => [
			layer.props.id as string,
			layer.props.beforeId as string | undefined,
		]);
	const initial = order();
	expect(initial[0]).toEqual(["__mapsight_anchor", undefined]);
	expect(initial.length).toBeGreaterThan(2);
	initial.slice(1).forEach(([, beforeId], index) => {
		expect(beforeId).toBe(initial[index + 2]?.[0] ?? "__mapsight_anchor");
	});
	await update(() => {
		store.dispatch(setLayerVisibility("map", "base", false));
	});
	await update(() => {
		store.dispatch(setLayerVisibility("map", "base", true));
	});
	expect(order()).toEqual(initial);

	await update(() => {
		emit("GeoJSONSource", "onPress", {
			features: [{properties: {[featureIdProperty]: "0"}}],
		});
	});
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual(["0"]);
	await update(() => {
		emit("Map", "onPress", {});
	});
	expect(selectSelectionFeatureIdsSelector(store.getState())).toEqual([]);
});

it("shows every row until something is selected when showing selected only", async () => {
	const store = setup(false, {showSelectedOnly: true});
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightFeatureList sort={false} />
			</Provider>,
		),
	);
	expect(all("Pressable")).toHaveLength(3);
	await update(() => {
		emit("Pressable", "onPress", undefined, 1);
	});
	expect(all("Text").map((text) => text.children)).toEqual([["Garden"]]);
});

it("lets edit taps reach the map past clusters and prefers handles in any hit order", async () => {
	const store = setup();
	let created = 0;
	const editor = createFeatureEditor(store, {
		layerId: "poi",
		mode: "DRAW_POINT",
		createId: () => "new" + String(++created),
	});
	await update(() =>
		root.render(
			<Provider store={store}>
				<MapsightMap options={{editor}} />
			</Provider>,
		),
	);
	await update(() => {
		const stop = emit("GeoJSONSource", "onPress", {
			lngLat: [3, 4],
			features: [
				{
					properties: {cluster_id: 1, point_count: 2},
					geometry: {type: "Point", coordinates: [1, 1]},
				},
			],
		});
		expect(stop).not.toHaveBeenCalled();
		emit("Map", "onPress", {lngLat: [3, 4]});
	});
	expect(getClusterExpansionZoom).not.toHaveBeenCalled();
	const data = () =>
		(all("GeoJSONSource")[0]?.props.data as {features: Feature[]}).features;
	expect(data().at(-1)).toMatchObject({
		id: "new1",
		geometry: {type: "Point", coordinates: [3, 4]},
	});

	await update(() => {
		editor.setMode("DRAW_LINESTRING");
		emit("Map", "onPress", {lngLat: [3, 4]});
		emit("Map", "onPress", {lngLat: [5, 6]});
		editor.finish();
		editor.setMode("MODIFY");
		emit("GeoJSONSource", "onPress", {
			lngLat: [3, 4],
			features: [{properties: {[featureIdProperty]: "new2"}}],
		});
	});
	const overlay = (
		all("GeoJSONSource")[1]?.props.data as {features: Feature[]}
	).features;
	const midpoint = overlay.find((f) => f.properties.kind === "midpoint");
	const edge = overlay.find((f) => typeof f.properties.handle !== "number");
	expect(midpoint).toBeDefined();
	expect(editor.getSnapshot().placing).toBe(false);
	await update(() => {
		const stop = emit(
			"GeoJSONSource",
			"onPress",
			{lngLat: [4, 5], features: [edge ?? {properties: {}}, midpoint]},
			1,
		);
		expect(stop).toHaveBeenCalledOnce();
	});
	expect(editor.getSnapshot().placing).toBe(true);
	await update(() => editor.dispose());
});
