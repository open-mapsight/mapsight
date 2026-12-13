import type {
	EditHit,
	EditorSnapshot,
	FeatureEditor,
} from "@mapsight/ui-headless/feature-editor";
import type {FeatureCollection} from "geojson";

import {type LayerGroup, type Scene, featureIdProperty} from "./layers";

const id = "mapsight-editor";

export function editorHit(
	group?: LayerGroup,
	properties?: Record<string, unknown> | null,
): EditHit {
	const handle = properties?.handle;
	if (group?.id === id && typeof handle === "number") return {handle};
	const featureId = properties?.[featureIdProperty];
	return typeof featureId === "string" ? {featureId} : {};
}

function overlay(layerId: string, snapshot: EditorSnapshot): LayerGroup {
	const data: FeatureCollection = {type: "FeatureCollection", features: []};
	const {geometry, handles, activeHandle, featureId} = snapshot;
	if (geometry && (!handles.length || !geometry.type.endsWith("Point"))) {
		data.features.push({
			type: "Feature",
			geometry,
			properties:
				featureId === undefined ? {} : {[featureIdProperty]: featureId},
		});
	}
	handles.forEach(({position, kind}, handle) => {
		data.features.push({
			type: "Feature",
			geometry: {type: "Point", coordinates: position},
			properties: {handle, kind, active: activeHandle === handle},
		});
	});
	return {
		id,
		layerId,
		source: {type: "geojson", data},
		interactive: true,
		layers: [
			{
				type: "fill",
				id: id + ":area",
				source: id,
				filter: ["==", ["geometry-type"], "Polygon"],
				paint: {"fill-color": "#2663db", "fill-opacity": 0.18},
			},
			{
				type: "line",
				id: id + ":edge",
				source: id,
				paint: {"line-color": "#2663db", "line-width": 3},
			},
			{
				type: "circle",
				id: id + ":handle",
				source: id,
				paint: {
					"circle-color": [
						"case",
						["==", ["get", "active"], true],
						"#fda629",
						"#fff",
					],
					"circle-radius": [
						"case",
						["==", ["get", "kind"], "midpoint"],
						5,
						8,
					],
					"circle-stroke-width": 2,
					"circle-stroke-color": "#174679",
				},
			},
		],
	};
}

/** Keep transient edits separate from cached feature sources and clustering. */
export function editingScene(scene: Scene, editor?: FeatureEditor): Scene {
	const snapshot = editor?.getSnapshot();
	if (!editor || !snapshot?.active) return scene;
	const groups = scene.groups.map((group) => {
		const interactive = group.layerId === editor.layerId;
		return group.interactive === interactive
			? group
			: {...group, interactive};
	});
	if (snapshot.geometry) groups.push(overlay(editor.layerId, snapshot));
	return {...scene, groups};
}
