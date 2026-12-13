import type {
	GeoJSONSourceSpecification,
	LayerSpecification,
	RasterSourceSpecification,
} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless/map-renderer";
import type {FeatureCollection} from "geojson";

import {isVectorFeatureSource} from "@mapsight/core/lib/map/state";
import type {Feature} from "@mapsight/core/types";

import {
	defaultClusterLayers,
	defaultRasterLayers,
	defaultVectorLayers,
} from "./default-style";
import {dataFor} from "./feature-data";
import {rasterSource} from "./raster";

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

export {featureIdProperty} from "./feature-data";

function opacity(layer: RenderLayer) {
	const value = layer.definition.options?.opacity;
	return typeof value === "number" ? Math.min(1, Math.max(0, value)) : 1;
}

function order(layer: RenderLayer) {
	const z = layer.definition.options?.zIndex;
	return typeof z === "number" ? z : 0;
}

/** One compiler per map. Changes of selection or style reuse the GeoJSON object. */
export function createSceneBuilder(options: LayerOptions = {}) {
	const cache = new WeakMap<readonly Feature[], FeatureCollection>();
	const compiled = new WeakMap<RenderLayer, LayerGroup | null>();
	function group(layer: RenderLayer): LayerGroup | null {
		const previous = compiled.get(layer);
		if (previous !== undefined) return previous;
		const id = "mapsight:" + layer.id;
		const alpha = opacity(layer);
		const source = layer.definition.options?.source;
		let spec: LayerGroup["source"];
		let defaults: SourceLayer[];
		if (layer.features && isVectorFeatureSource(source)) {
			let data = cache.get(layer.features);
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
			defaults = defaultVectorLayers(layer, id, alpha);
			if (cluster)
				defaults.push(
					...defaultClusterLayers(
						id,
						alpha,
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
			defaults = defaultRasterLayers(id, alpha);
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

	return (layers: readonly RenderLayer[]): Scene => {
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
