import type {
	EditHit,
	EditorSnapshot,
	FeatureEditor,
} from "@mapsight/ui-headless/feature-editor";
import type {FeatureCollection} from "geojson";

import {defaultEditorLayers} from "./default-editor-style";
import {featureIdProperty} from "./feature-data";
import type {LayerGroup, Scene, SourceLayer} from "./layers";

export interface EditorLayerOptions {
	editor?: FeatureEditor;
	/** Override the preview and handle styles independently of saved features. */
	styleEditorLayers?: (
		snapshot: EditorSnapshot,
		sourceId: string,
		defaults: SourceLayer[],
	) => SourceLayer[];
}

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

function overlay(
	layerId: string,
	snapshot: EditorSnapshot,
	style: EditorLayerOptions["styleEditorLayers"],
): LayerGroup {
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
	const defaults = defaultEditorLayers(id);
	return {
		id,
		layerId,
		source: {type: "geojson", data},
		interactive: true,
		layers: style?.(snapshot, id, defaults) ?? defaults,
	};
}

/** Keep transient edits separate from cached feature sources and clustering. */
export function editingScene(
	scene: Scene,
	{editor, styleEditorLayers}: EditorLayerOptions,
): Scene {
	const snapshot = editor?.getSnapshot();
	if (!editor || !snapshot?.active) return scene;
	const groups = scene.groups.map((group) => {
		const interactive = group.layerId === editor.layerId;
		return group.interactive === interactive
			? group
			: {...group, interactive};
	});
	if (snapshot.geometry)
		groups.push(overlay(editor.layerId, snapshot, styleEditorLayers));
	return {...scene, groups};
}
