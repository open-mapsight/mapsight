import type {ExpressionSpecification} from "@maplibre/maplibre-gl-style-spec";
import type {RenderLayer} from "@mapsight/ui-headless/map-renderer";

import {getFilteredFeatures} from "@mapsight/core/lib/feature-selections/selectors";

import {featureIdProperty} from "./feature-data";
import type {SourceLayer} from "./layers";

export function defaultVectorLayers(
	layer: RenderLayer,
	source: string,
	alpha: number,
): SourceLayer[] {
	const selections = layer.selections;
	const ids = (selection: string) =>
		getFilteredFeatures(selections?.[selection]) ?? [];
	const {
		touch,
		mousedown,
		mouseover = "highlight",
	} = layer.definition.options?.selections ?? {};
	const highlighted = [mouseover, "preselect"];
	const pressed = [...new Set([touch, mousedown])].filter(
		(name) => name !== undefined,
	);
	// A selection that only highlights keeps that color, unless nothing else
	// shows the pressed feature.
	const selected = pressed.filter((name) => !highlighted.includes(name));
	const active = (
		selected.length ? selected : pressed.length ? pressed : ["select"]
	).flatMap(ids);
	const highlight = highlighted.flatMap(ids);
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
export function defaultClusterLayers(
	source: string,
	alpha: number,
	labels: boolean,
) {
	const layers: SourceLayer[] = [
		{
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
		},
	];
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

export function defaultRasterLayers(
	source: string,
	alpha: number,
): SourceLayer[] {
	return [
		{
			type: "raster",
			id: source + ":tiles",
			source,
			paint: {"raster-opacity": alpha},
		},
	];
}
