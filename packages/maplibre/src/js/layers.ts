import type {
	GeoJSONSourceSpecification,
	LayerSpecification,
	RasterSourceSpecification,
} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless/map-renderer";
import type {FeatureCollection} from "geojson";

import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";
import {isVectorFeatureSource} from "@mapsight/core/lib/map/state";
import type {Feature} from "@mapsight/core/types";

import {
	defaultClusterLayers,
	defaultRasterLayers,
	defaultVectorLayers,
} from "./default-style";
import {dataFor, featureIdProperty} from "./feature-data";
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
	/**
	 * Called once per layer that the renderer cannot draw. Without it,
	 * development builds log a warning.
	 */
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
	let compiled = new WeakMap<RenderLayer, LayerGroup | null>();
	const styler =
		options.vectorStyle &&
		createVectorStyler(options.vectorStyle, featureIdProperty);
	let view: StyleView = {zoom: 0};
	const reported = new Set<string>();
	function warnOnce(message: string) {
		if (reported.has(message)) return;
		reported.add(message);
		if (isDevelopment()) console.warn("[mapsight] " + message);
	}
	function reportSkipped(layer: RenderLayer) {
		const {type, options: layerOptions} = layer.definition;
		const kind = [type, layerOptions?.source?.type].filter(Boolean);
		if (!options.onUnsupportedLayer)
			warnOnce(
				`The MapLibre renderer does not support the layer "${layer.id}" (${kind.join(", ")}) and skips it.`,
			);
		else if (!reported.has(layer.id)) {
			reported.add(layer.id);
			options.onUnsupportedLayer(layer);
		}
	}
	function reportIgnoredSettings(layer: RenderLayer) {
		const {opacity, styleTransforms} = layer.definition.options ?? {};
		if ((opacity ?? 1) !== 1 || styleTransforms)
			warnOnce(
				`The MapLibre renderer uses the style of the layer "${layer.id}" as it is and ignores its opacity and styleTransforms.`,
			);
	}
	function group(layer: RenderLayer): LayerGroup | null {
		const previous = compiled.get(layer);
		if (previous !== undefined) return previous;
		const id = "mapsight:" + layer.id;
		const alpha = opacity(layer);
		const source = layer.definition.options?.source;
		let spec: LayerGroup["source"];
		let defaults: SourceLayer[];
		if (layer.features && isVectorFeatureSource(source)) {
			const styled = styler?.(layer, layer.features, id, view, alpha);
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
			defaults = styled?.layers ?? defaultVectorLayers(layer, id, alpha);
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
				reportSkipped(layer);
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
				reportIgnoredSettings(layer);
				scene.styleUrl = url;
				continue;
			}
			const item = group(layer);
			if (item) scene.groups.push(item);
		}
		return scene;
	};
}
