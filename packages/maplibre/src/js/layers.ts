import type {
	ExpressionSpecification,
	GeoJSONSourceSpecification,
	LayerSpecification,
	RasterSourceSpecification,
} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless/map-renderer";
import type {FeatureCollection} from "geojson";

import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";
import {isVectorFeatureSource} from "@mapsight/core/lib/map/state";
import type {Feature} from "@mapsight/core/types";

import {rasterSource} from "./raster";
import {
	type StyleView,
	type VectorStyleOptions,
	createVectorStyler,
	sameStyleView,
} from "./styles";

export type SourceLayer = Extract<
	LayerSpecification,
	{
		type:
			| "circle"
			| "fill"
			| "line"
			| "symbol"
			| "fill-extrusion"
			| "heatmap"
			| "raster";
	}
>;
export interface LayerGroup {
	id: string;
	layerId: string;
	source: GeoJSONSourceSpecification | RasterSourceSpecification;
	layers: SourceLayer[];
	interactive: boolean;
}
export interface Scene {
	styleUrl?: string;
	groups: LayerGroup[];
}
export interface LayerOptions {
	vectorStyle?: VectorStyleOptions;
	/** Override the generated style, including symbol layers that reference host images. */
	styleLayers?: (
		layer: RenderLayer,
		sourceId: string,
		defaults: SourceLayer[],
	) => SourceLayer[];
	onUnsupportedLayer?: (layer: RenderLayer) => void;
	/** Enable count labels when the base style supplies glyphs. */
	clusterLabels?: boolean;
}

export const featureIdProperty = "__mapsight_id";
function dataFor(features: readonly Feature[]): FeatureCollection {
	return {
		type: "FeatureCollection",
		features: features
			.filter((feature) => feature.geometry)
			.map((feature) => ({
				...feature,
				properties: {
					...feature.properties,
					[featureIdProperty]: String(feature.id),
				},
			})),
	};
}

function opacity(layer: RenderLayer) {
	const value = layer.definition.options?.opacity;
	return typeof value === "number" ? Math.min(1, Math.max(0, value)) : 1;
}

function vectorLayers(layer: RenderLayer, source: string): SourceLayer[] {
	const alpha = opacity(layer);
	const selections = layer.selections;
	const ids = (selection: string) =>
		getFilteredFeatures(selections?.[selection]) ?? [];
	const active = ids(
		layer.definition.options?.selections?.touch ??
			layer.definition.options?.selections?.mousedown ??
			"select",
	);
	const highlight = ids(
		layer.definition.options?.selections?.mouseover ?? "highlight",
	).concat(ids("preselect"));
	const color: ExpressionSpecification = [
		"case",
		["in", ["get", featureIdProperty], ["literal", active]],
		"#db3e28",
		["in", ["get", featureIdProperty], ["literal", highlight]],
		"#e59213",
		"#1664b4",
	];
	return [
		{
			type: "fill",
			id: source + ":fill",
			source,
			filter: ["==", ["geometry-type"], "Polygon"],
			paint: {"fill-color": color, "fill-opacity": alpha * 0.32},
		},
		{
			type: "line",
			id: source + ":line",
			source,
			filter: ["!=", ["geometry-type"], "Point"],
			paint: {
				"line-color": color,
				"line-width": 3,
				"line-opacity": alpha,
			},
		},
		{
			type: "circle",
			id: source + ":point",
			source,
			filter: [
				"all",
				["==", ["geometry-type"], "Point"],
				["has", featureIdProperty],
			],
			paint: {
				"circle-color": color,
				"circle-radius": 7,
				"circle-opacity": alpha,
				"circle-stroke-width": 2,
				"circle-stroke-color": "#fff",
				"circle-stroke-opacity": alpha,
			},
		},
	];
}
function clusterLayers(source: string, alpha: number, labels: boolean) {
	const layers: SourceLayer[] = [];
	layers.push({
		type: "circle",
		id: source + ":cluster",
		source,
		filter: ["has", "cluster_id"],
		paint: {
			"circle-color": "#174679",
			"circle-radius": [
				"step",
				["get", "point_count"],
				14,
				10,
				19,
				100,
				24,
			],
			"circle-opacity": alpha,
		},
	});
	if (labels)
		layers.push({
			type: "symbol",
			id: source + ":count",
			source,
			filter: ["has", "cluster_id"],
			layout: {
				"text-field": "{point_count_abbreviated}",
				"text-size": 12,
				"text-allow-overlap": true,
			},
			paint: {"text-color": "#fff", "text-opacity": alpha},
		});
	return layers;
}

function order(layer: RenderLayer) {
	const z = layer.definition.options?.zIndex;
	return typeof z === "number" ? z : 0;
}

/** One compiler per map. Changes of selection or style reuse the GeoJSON object. */
export function createSceneBuilder(options: LayerOptions = {}) {
	const cache = new WeakMap<readonly Feature[], FeatureCollection>();
	let compiled = new WeakMap<RenderLayer, LayerGroup | null>();
	const styler =
		options.vectorStyle &&
		createVectorStyler(options.vectorStyle, featureIdProperty);
	let view: StyleView = {zoom: 0};
	function group(layer: RenderLayer): LayerGroup | null {
		const previous = compiled.get(layer);
		if (previous !== undefined) return previous;
		const id = "mapsight:" + layer.id;
		const source = layer.definition.options?.source;
		let spec: LayerGroup["source"];
		let defaults: SourceLayer[];
		if (layer.features && isVectorFeatureSource(source)) {
			const styled = styler?.(
				layer,
				layer.features,
				id,
				view,
				opacity(layer),
			);
			let data = styled?.data ?? cache.get(layer.features);
			if (!data) {
				data = dataFor(layer.features);
				cache.set(layer.features, data);
			}
			const cluster = source.options.clusterFeatures === true;
			spec = {type: "geojson", data, cluster};
			if (cluster) {
				const config = source.options.clusterFeaturesOptions;
				spec.clusterRadius =
					typeof config?.distance === "number" ? config.distance : 20;
				if (typeof config?.maxZoom === "number")
					spec.clusterMaxZoom = Math.max(
						0,
						Math.floor(config.maxZoom - 1),
					);
			}
			defaults = styled?.layers ?? vectorLayers(layer, id);
			if (cluster)
				defaults.push(
					...clusterLayers(
						id,
						opacity(layer),
						options.clusterLabels === true,
					),
				);
		} else {
			const raster = rasterSource(layer.definition);
			if (!raster) {
				options.onUnsupportedLayer?.(layer);
				compiled.set(layer, null);
				return null;
			}
			spec = raster;
			defaults = [
				{
					type: "raster",
					id: id + ":tiles",
					source: id,
					paint: {"raster-opacity": opacity(layer)},
				},
			];
		}
		const layers = options.styleLayers?.(layer, id, defaults) ?? defaults;
		const interactive =
			spec.type === "geojson" &&
			(spec.cluster === true ||
				Object.keys(layer.definition.options?.selections ?? {}).length >
					0);
		const result = {
			id,
			layerId: layer.id,
			source: spec,
			layers,
			interactive,
		};
		compiled.set(layer, result);
		return result;
	}

	return (
		layers: readonly RenderLayer[],
		level: number | StyleView = 0,
	): Scene => {
		const next = typeof level === "number" ? {zoom: level} : level;
		if (styler && !sameStyleView(view, next)) {
			view = next;
			compiled = new WeakMap();
		}
		const scene: Scene = {groups: []};
		for (const layer of [...layers].sort((a, b) => order(a) - order(b))) {
			const url = layer.definition.options?.styleUrl;
			if (
				layer.definition.type === "MapboxVectorLayer" &&
				typeof url === "string"
			) {
				scene.styleUrl = url;
				continue;
			}
			const item = group(layer);
			if (item) scene.groups.push(item);
		}
		return scene;
	};
}
