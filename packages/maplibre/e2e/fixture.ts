import {setWorkerUrl} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

import "maplibre-gl/dist/maplibre-gl.css";

import {interactiveFeatures} from "@mapsight/ui-headless/config/map/layers";
import {
	createFeatureEditor,
	createFeatureListSelector,
	createHeadlessMapsightStore,
	featureList,
	features,
	filterListQuery,
	map,
	plain,
	selectListFeature,
	selectedFeatureSelector,
} from "@mapsight/ui-headless/runtime";

import {set} from "@mapsight/core/lib/base/actions";
import {setData} from "@mapsight/core/lib/feature-sources/actions";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import {
	animate,
	removeLayer,
	setLayerVisibility,
} from "@mapsight/core/lib/map/actions";
import type {MapState} from "@mapsight/core/lib/map/state";
import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {Feature} from "@mapsight/core/types";

import type {StyleDeclarations} from "../src/js/index";
import {createMapLibreMap} from "../src/js/web";

setWorkerUrl(workerUrl);
const point: Feature = {
	type: "Feature",
	id: "tree:A",
	geometry: {type: "Point", coordinates: [0, 0]},
	properties: {name: "Tree"},
};
const {store} = createHeadlessMapsightStore({
	...features({
		places: {
			enableHistory: true,
			...plain({
				features: [
					point,
					{
						...point,
						id: "park",
						properties: {name: "Park"},
						geometry: {type: "Point", coordinates: [30, 5]},
					},
				],
			}),
		},
	}),
	...featureList("places", true),
	...map(
		{sites: interactiveFeatures("places", true)},
		{center: [0, 0], zoom: 7, minZoom: 3, maxZoom: 18},
	),
});
const errors: string[] = [];
const styleUrl = new URLSearchParams(location.search).has("styled")
	? "/test-style.js"
	: undefined;
const vectorStyle = styleUrl
	? {
			declarations: (
				(await import(/* @vite-ignore */ styleUrl)) as {
					default: StyleDeclarations;
				}
			).default,
		}
	: undefined;
const editor = new URLSearchParams(location.search).has("edit")
	? createFeatureEditor(store, {layerId: "sites"})
	: undefined;
const gl = createMapLibreMap(
	store,
	{container: "map", attributionControl: false},
	{
		editor,
		vectorStyle,
		onError: (error) => errors.push(error.message),
		reducedMotion: true,
	},
);
function hits() {
	return gl
		.queryRenderedFeatures([320, 240])
		.map((hit) => String(hit.properties.__mapsight_id));
}
const selectPage = createFeatureListSelector();
const results = document.querySelector("#results")!;
const query = document.querySelector<HTMLInputElement>("#query")!;
query.oninput = () => store.dispatch(filterListQuery(query.value));
function renderList() {
	const state = store.getState();
	const selected = selectedFeatureSelector(state);
	const rows = selectPage(state).filteredFeatures;
	results.replaceChildren(
		...rows.map((item) => {
			const button = document.createElement("button");
			button.textContent = String(item.properties.name);
			button.setAttribute(
				"aria-pressed",
				String(selected?.id === item.id),
			);
			button.onclick = () => store.dispatch(selectListFeature(item.id));
			return button;
		}),
	);
}
const unsubscribe = store.subscribe(renderList);
renderList();

const fixture = {
	editor,
	data: () =>
		(store.getState().featureSources as FeatureSourcesState).places!.data!
			.features!,
	at: (x: number, y: number) =>
		gl.queryRenderedFeatures([x, y]).map((f) => f.source),
	layersAt: (x: number, y: number) =>
		gl.queryRenderedFeatures([x, y]).map((f) => f.layer.id),
	project: (position: number[]) => {
		const {x, y} = gl.project([position[0]!, position[1]!]);
		return [Math.round(x), Math.round(y)];
	},
	center: () => gl.getCenter().toArray(),
	errors,
	hits,
	hitAt: (x: number) => gl.queryRenderedFeatures([x, 240]).length,
	webgl: () => Boolean(gl.getCanvas().getContext("webgl2")),
	zoom: () => gl.getZoom(),
	selected: () => selectedFeatureSelector(store.getState())?.id,
	visible: (value: boolean) =>
		store.dispatch(setLayerVisibility("map", "sites", value)),
	update: () =>
		store.dispatch(
			setData("featureSources", "places", {
				type: "FeatureCollection",
				features: [{...point, id: "tree:B"}],
			}),
		),
	resize: (height: number) => {
		gl.getContainer().style.height = height + "px";
		gl.resize();
	},
	move: () => store.dispatch(animate("map", {zoom: 10, duration: 0})),
	constrain: (minZoom: number, maxZoom: number) => {
		store.dispatch(
			set(["map", "view"], {
				...viewStateSelector(store.getState().map as MapState),
				minZoom,
				maxZoom,
			}),
		);
		return [gl.getMinZoom(), gl.getMaxZoom()];
	},
	userMove: () => {
		gl.jumpTo({zoom: 5.25, bearing: 90});
		return store.getState().map?.view;
	},
	reload: () => {
		gl.setStyle({version: 8, sources: {}, layers: []}, {diff: false});
	},
	remove: () => store.dispatch(removeLayer("map", "sites")),
	destroy: () => {
		unsubscribe();
		gl.remove();
		editor?.dispose();
		store.dispatch(animate("map", {zoom: 7}));
	},
};
declare global {
	interface Window {
		fixture: typeof fixture;
	}
}
window.fixture = fixture;
