import {
	addFeature,
	redo,
	removeFeature,
	undo,
	updateFeature,
} from "@mapsight/core/lib/feature-sources/actions";
import {
	canRedo,
	canUndo,
	createFilteredFeatureSourceSelector,
	hasFeatureSourceFeatureId,
} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import type {EditorMode} from "@mapsight/core/lib/map/editor-mode";
import {
	type MapState,
	isVectorFeatureSource,
} from "@mapsight/core/lib/map/state";
import type {EnhancedStore, Feature} from "@mapsight/core/types";

import {FEATURE_SOURCES, MAP} from "./config/constants/controllers";
import {
	type EditGeometry,
	type EditHandle,
	type EditPosition,
	editHandles,
	editVertex,
	samePoint,
	translate,
	validPath,
} from "./edit-geometry";

export {EDITOR_MODE, type EditorMode} from "@mapsight/core/lib/map/editor-mode";
export type {EditHandle, EditPosition} from "./edit-geometry";

export interface EditorOptions {
	layerId: string;
	mapName?: string;
	mode?: EditorMode;
	createId?: () => string;
	properties?: Feature["properties"];
	/** For dedicated inputs. Replaces all features, including filtered ones. */
	replacePrevious?: boolean;
}

export interface EditHit {
	featureId?: string;
	handle?: number;
}
export interface EditorSnapshot {
	mode: EditorMode;
	active: boolean;
	placing: boolean;
	featureId?: string;
	geometry?: EditGeometry;
	handles: readonly EditHandle[];
	activeHandle?: number;
	canFinish: boolean;
	canUndo: boolean;
	canRedo: boolean;
}

function validPosition([x, y]: EditPosition) {
	return Number.isFinite(x) && Number.isFinite(y) && Math.abs(y) <= 90;
}

function sketch(
	path: EditPosition[],
	polygon: boolean,
): EditGeometry | undefined {
	if (!path.length) return;
	if (path.length === 1) return {type: "Point", coordinates: path[0]!};
	if (polygon && path.length >= 3)
		return {type: "Polygon", coordinates: [[...path, path[0]!]]};
	return {type: "LineString", coordinates: path};
}

function target(map: MapState, layerId: string) {
	const source = map?.layers[layerId]?.options?.source;
	if (!isVectorFeatureSource(source) || !source.options.featureSourceId)
		return;
	return {
		id: source.options.featureSourceId,
		controller:
			source.options.featureSourcesControllerName ?? FEATURE_SOURCES,
	};
}

let sequence = 0;

/** One transient edit per layer. Only finished edits enter source history. */
export function createFeatureEditor(
	store: EnhancedStore,
	options: EditorOptions,
) {
	const {layerId, mapName = MAP} = options;
	const map = () => store.getState()[mapName] as MapState;
	const initial = target(map(), layerId);
	if (!initial)
		throw new TypeError("Expected a feature layer with a source ID");
	const {controller, id} = initial;
	const source = () =>
		(store.getState()[controller] as FeatureSourcesState | undefined)?.[id];
	const filtered = createFilteredFeatureSourceSelector(
		controller,
		id,
		mapName,
	);
	const listeners = new Set<() => void>();
	let mode: EditorMode = options.mode ?? "NAVIGATE";
	let disposed = false;
	let path: EditPosition[] = [];
	let selected: Feature | undefined;
	let placement:
		{origin: EditPosition; handle?: EditHandle; index?: number} | undefined;
	let preview: EditGeometry | undefined;
	let previousData = source()?.data;
	let definition = map().layers[layerId];
	let compatible = true;

	function clear() {
		selected = undefined;
		placement = undefined;
		preview = undefined;
		path = [];
	}
	function availability() {
		const data = source();
		const available =
			!disposed &&
			compatible &&
			!!data &&
			!data.isLoading &&
			!!map().visibleLayers?.includes(layerId);
		return {
			active: available && mode !== "NAVIGATE" && mode !== "SELECT",
			canUndo:
				available && (!!path.length || !!placement || canUndo(data)),
			canRedo: available && !path.length && !placement && canRedo(data),
		};
	}
	function snapshot(): EditorSnapshot {
		return {
			mode,
			...availability(),
			placing: !!placement,
			featureId: selected?.id,
			geometry: preview,
			handles:
				preview && mode === "MODIFY"
					? editHandles(preview)
					: path.map((position, index) => ({
							position,
							part: 0,
							index,
							kind: "vertex",
						})),
			activeHandle:
				placement?.index !== undefined &&
				placement.handle?.kind === "midpoint" &&
				preview !== selected?.geometry
					? placement.index + 1
					: placement?.index,
			canFinish:
				path.length > 0 && validPath(path, mode === "DRAW_POLYGON"),
		};
	}
	let current = snapshot();
	function emit() {
		current = snapshot();
		for (const listener of listeners) listener();
	}
	function cancel() {
		clear();
		emit();
	}
	function find(featureId: string) {
		const visible = filtered(store.getState());
		if (
			!visible ||
			!(visible.featuresById
				? Object.hasOwn(visible.featuresById, featureId)
				: hasFeatureSourceFeatureId(visible, featureId))
		)
			return;
		const data = source();
		return (
			data?.featuresById?.[featureId] ??
			data?.data?.features?.find((f) => f.id === featureId)
		);
	}
	const stop = store.subscribe(() => {
		const next = map().layers[layerId];
		if (next !== definition) {
			definition = next;
			const nextSource = target(map(), layerId);
			compatible =
				!!nextSource &&
				nextSource.id === id &&
				nextSource.controller === controller;
		}
		const data = source();
		const changed = previousData !== data?.data;
		previousData = data?.data;
		if (
			changed ||
			(selected && selected !== find(selected.id)) ||
			!compatible ||
			data?.isLoading ||
			!map().visibleLayers?.includes(layerId)
		) {
			clear();
		}
		const nextState = availability();
		if (
			changed ||
			current.active !== nextState.active ||
			current.canUndo !== nextState.canUndo ||
			current.canRedo !== nextState.canRedo ||
			current.geometry !== preview
		)
			emit();
	});
	function add(geometry: EditGeometry) {
		const data = source();
		if (!current.active || !data) return false;
		const key =
			options.createId?.() ??
			"draw-" + Date.now().toString(36) + "-" + (++sequence).toString(36);
		if (
			!key ||
			(!options.replacePrevious && hasFeatureSourceFeatureId(data, key))
		)
			return false;
		clear();
		store.dispatch(
			addFeature(
				controller,
				id,
				{
					type: "Feature",
					id: key,
					geometry,
					properties: {...options.properties},
				},
				{replacePrevious: options.replacePrevious},
			),
		);
		return true;
	}
	function finish() {
		if (!current.canFinish || !preview) return false;
		return add(preview);
	}
	function update(geometry: EditGeometry) {
		if (!selected || !current.active || find(selected.id) !== selected)
			return false;
		const feature = {...selected, geometry};
		delete feature.bbox;
		clear();
		store.dispatch(updateFeature(controller, id, feature.id, feature));
		return true;
	}
	function begin(position: EditPosition, hit: EditHit) {
		if (
			!current.active ||
			!validPosition(position) ||
			placement ||
			(mode !== "MODIFY" && mode !== "TRANSLATE")
		)
			return false;
		let handle =
			hit.handle === undefined ? undefined : current.handles[hit.handle];
		const feature = handle
			? selected
			: hit.featureId && find(hit.featureId);
		if (
			!feature ||
			!feature.geometry ||
			feature.geometry.type === "GeometryCollection"
		)
			return false;
		selected = feature;
		preview = feature.geometry;
		if (mode === "MODIFY" && feature.geometry.type === "Point")
			handle = editHandles(feature.geometry)[0];
		if (mode === "TRANSLATE" || handle)
			placement = {
				origin: position,
				handle,
				index: handle ? (hit.handle ?? 0) : undefined,
			};
		emit();
		return true;
	}
	function moved(position: EditPosition) {
		const shape = selected?.geometry;
		if (!shape || shape.type === "GeometryCollection" || !placement) return;
		return placement.handle
			? editVertex(shape, placement.handle, position)
			: translate(shape, placement.origin, position);
	}
	function move(position: EditPosition) {
		if (!validPosition(position)) return false;
		const geometry = moved(position);
		if (!geometry) return false;
		preview = geometry;
		emit();
		return true;
	}
	function tap(position: EditPosition, hit: EditHit = {}) {
		if (!current.active || !validPosition(position)) return false;
		if (mode === "DRAW_POINT")
			return add({type: "Point", coordinates: position});
		if (mode === "DRAW_LINESTRING" || mode === "DRAW_POLYGON") {
			const polygon = mode === "DRAW_POLYGON";
			if (
				hit.handle === (polygon ? 0 : path.length - 1) &&
				current.canFinish
			)
				return finish();
			if (!path.length || !samePoint(path[path.length - 1]!, position))
				path = [...path, position];
			preview = sketch(path, polygon);
			emit();
			return true;
		}
		if (placement) {
			const geometry = moved(position);
			return !!geometry && update(geometry);
		}
		if (!begin(position, hit)) cancel();
		return true;
	}
	function remove() {
		if (!current.active) return false;
		if (path.length) {
			path = path.slice(0, -1);
			preview = sketch(path, mode === "DRAW_POLYGON");
			emit();
			return true;
		}
		if (!selected || selected.geometry.type === "GeometryCollection")
			return false;
		if (placement?.handle && selected.geometry.type !== "Point") {
			const geometry = editVertex(selected.geometry, placement.handle);
			return !!geometry && update(geometry);
		}
		const key = selected.id;
		clear();
		store.dispatch(removeFeature(controller, id, key));
		return true;
	}
	return {
		layerId,
		mapName,
		begin,
		move,
		tap,
		remove,
		cancel,
		finish,
		getSnapshot: () => current,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		setMode(next: EditorMode) {
			mode = next;
			cancel();
		},
		undo() {
			if (!current.canUndo) return false;
			if (path.length) return remove();
			if (placement) cancel();
			else store.dispatch(undo(controller, id));
			return true;
		},
		redo() {
			if (!current.canRedo) return false;
			store.dispatch(redo(controller, id));
			return true;
		},
		dispose() {
			stop();
			disposed = true;
			cancel();
			listeners.clear();
		},
	};
}

export type FeatureEditor = ReturnType<typeof createFeatureEditor>;
