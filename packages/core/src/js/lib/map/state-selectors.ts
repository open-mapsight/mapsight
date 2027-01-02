import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";
import isEqual from "lodash/isEqual";
import unique from "lodash/uniq";

import reduceByKeys from "@mapsight/lib-redux/reducers/reduce-by-keys";

import type {
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {FeatureInteractionName} from "@/lib/map/lib/featureInteractionNames";
import type {LayerState, MapState, MapViewState} from "@/lib/map/state";
import {isVectorFeatureSource} from "@/lib/map/state";
import type {State} from "@/types";

import {isNonNullable, mapNonNullable} from "../../internal/nonNullable";

export type MapExtent = [number, number, number, number];

/**
 * select all layers from state
 */
export const layersSelector = (state: MapState) => state.layers;

export const makeLayerTitleSelector = (id: string) => (state: MapState) =>
	state.layers[id]?.metaData?.title ?? "";
export const makeLayerLockedInLayerSwitcherSelector =
	(id: string) => (state: MapState) =>
		state.layers[id]?.metaData?.lockedInLayerSwitcher ?? false;

export const makeLayerSelectionSelector =
	(id: string, interactionName: FeatureInteractionName) =>
	(state: MapState) =>
		state.layers[id]?.options?.selections?.[interactionName];

// Select the layers reference so view updates do not rebuild the ids. Reuse
// equal results when layer changes leave switcher membership and order intact.
export const layerIdsIntegratedSwitcherSelector: Selector<MapState, string[]> =
	createSelector(
		[layersSelector],
		(layers) =>
			layers
				? Object.keys(layers).filter(
						(id) => layers[id]?.metaData?.visibleInLayerSwitcher,
					)
				: [],
		{memoizeOptions: {resultEqualityCheck: isEqual}},
	);

export const layerIdsExternalSwitcherSelector: Selector<MapState, string[]> =
	createSelector(
		[layersSelector],
		(layers) =>
			layers
				? Object.keys(layers).filter(
						(id) =>
							layers[id]?.metaData
								?.visibleInExternalLayerSwitcher,
					)
				: [],
		{memoizeOptions: {resultEqualityCheck: isEqual}},
	);

export const makeLayerVisibleSelector =
	(layerId: string) => (state: MapState) =>
		state.layers[layerId]?.options?.visible ?? false;

export const makeFeatureSourceIdFromLayerIdSelector =
	(layerId: string) => (state: MapState) => {
		const source = state.layers[layerId]?.options?.source;
		if (!isVectorFeatureSource(source)) {
			return undefined;
		}
		return source.options.featureSourceId;
	};

export const makeFeatureSourceControllerNameFromLayerIdSelector =
	(layerId: string) => (state: MapState) => {
		const source = state.layers[layerId]?.options?.source;
		if (!isVectorFeatureSource(source)) {
			return undefined;
		}
		return source.options.featureSourcesControllerName;
	};

/**
 * create selector for featureState corresponding to the featureSource used by a layer
 *
 * @param layerId id of the layer for which the selector will be created
 * @returns selector with parameters state (mapsight selected already) and globalFeatureState (featureSources _not_ selected)
 */
export const makeFeatureSourceFromLayerIdSelector = (
	layerId: string,
): Selector<MapState, FeatureSourceState | null, [State]> =>
	createSelector(
		[
			(_, state: State) => state,
			makeFeatureSourceControllerNameFromLayerIdSelector(layerId),
			makeFeatureSourceIdFromLayerIdSelector(layerId),
		],
		(state, featureControllerName, featureSourceId) => {
			if (featureControllerName && featureSourceId) {
				return (
					(state[featureControllerName] as FeatureSourcesState)[
						featureSourceId
					] ?? null
				);
			}
			return null;
		},
	);

export const mapSizeSelector = (state: MapState) => state.size;

/** Raw view state as stored in Redux (no OpenLayers user-projection transform). */
export const viewStateSelector = (
	state: MapState,
): MapViewState | undefined => {
	const view = state.view;
	return typeof view === "object" && view !== null ? view : undefined;
};

/** Raw view center as stored in Redux (typically EPSG:3857). */
export const viewCenterStateSelector = (state: MapState) =>
	viewStateSelector(state)?.center;

/** Rounded zoom level. Use {@link viewResolutionSelector} for the exact value. */
export const viewZoomSelector = (state: MapState) =>
	viewStateSelector(state)?.zoom;
/** Rotation in radians; 0 when the view was never rotated. */
export const viewRotationSelector = (state: MapState) =>
	viewStateSelector(state)?.rotation ?? 0;
/** Map units per pixel in view projection (EPSG:3857), never in user projection units. */
export const viewResolutionSelector = (state: MapState) =>
	viewStateSelector(state)?.resolution;

/**
 * Pure-math equivalent of `ol/extent.getForViewAndSize`.
 * Returns `[minX, minY, maxX, maxY]` in the same projection as `center`.
 * Only the first two center coordinates (X and Y) are used.
 */
export function calculateViewExtent(
	center: readonly number[],
	resolution: number,
	rotation: number,
	size: readonly [width: number, height: number],
): MapExtent {
	const cx = center[0] ?? 0;
	const cy = center[1] ?? 0;
	const dx = (resolution * (size[0] ?? 0)) / 2;
	const dy = (resolution * (size[1] ?? 0)) / 2;
	const cosRotation = Math.cos(rotation);
	const sinRotation = Math.sin(rotation);
	const xCos = dx * cosRotation;
	const xSin = dx * sinRotation;
	const yCos = dy * cosRotation;
	const ySin = dy * sinRotation;
	const x = cx;
	const y = cy;
	const x0 = x - xCos + ySin;
	const x1 = x - xCos - ySin;
	const x2 = x + xCos - ySin;
	const x3 = x + xCos + ySin;
	const y0 = y - xSin - yCos;
	const y1 = y - xSin + yCos;
	const y2 = y + xSin + yCos;
	const y3 = y + xSin - yCos;
	return [
		Math.min(x0, x1, x2, x3),
		Math.min(y0, y1, y2, y3),
		Math.max(x0, x1, x2, x3),
		Math.max(y0, y1, y2, y3),
	];
}

export const viewportAnchorSelector = (state: MapState) => state.viewportAnchor;

// die tatsächlich von OpenLayer gerenderten Layer. wenn ein Layer mit option.visible grundsätzlich aktiv ist, aber an der angezeigten Stelle nichts beiträgt, ist er hier nicht verzeichnet.
export const visibleLayersSelector = (state: MapState) =>
	state.visibleLayers || [];

export type LayerAttributions = {[layerId: string]: string};

export const reduceLayersToAttributions = (
	layers?: MapState["layers"],
): LayerAttributions => {
	if (layers === undefined) {
		return {};
	}

	const entries = Object.keys(layers)
		.map((layerId) =>
			mapNonNullable(
				layers[layerId]?.metaData?.attribution,
				(attribution) => [layerId, attribution] as const,
			),
		)
		.filter(isNonNullable);
	return Object.fromEntries(entries);
};

export const layerAttributionsSelector: Selector<
	MapState,
	LayerAttributions | null
> = createSelector([layersSelector], reduceLayersToAttributions);

// TODO Dokumentation notwendig
export const getVisibleLayerAttributions = (
	visibleLayers: string[] | undefined,
	layerAttributions: LayerAttributions | null,
): LayerAttributions => {
	if (visibleLayers === undefined || layerAttributions === null) {
		return {};
	}

	const entries = unique(visibleLayers)
		.map((layerId) =>
			mapNonNullable(
				layerAttributions[layerId],
				(attribution: string | undefined) =>
					attribution ? ([layerId, attribution] as const) : null,
			),
		)
		.filter(isNonNullable);
	return Object.fromEntries(entries);
};

export const visibleLayerAttributionsSelector: Selector<
	MapState,
	LayerAttributions | null
> = createSelector(
	[visibleLayersSelector, layerAttributionsSelector],
	getVisibleLayerAttributions,
);

/** Attribution of one layer: plain text and/or markup that must be trusted. */
export type LayerAttributionParts = {
	/** `metaData.attribution` */
	text?: string;
	/** `metaData.dangerouslySetAttributionHtml` */
	html?: string;
};

export type LayerAttributionsParts = {[layerId: string]: LayerAttributionParts};

export const reduceLayersToAttributionParts = (
	layers?: MapState["layers"],
): LayerAttributionsParts => {
	if (layers === undefined) {
		return {};
	}

	const entries = Object.keys(layers)
		.map((layerId) => {
			const metaData = layers[layerId]?.metaData;
			const text = metaData?.attribution || undefined;
			const html = metaData?.dangerouslySetAttributionHtml || undefined;
			return text || html
				? ([
						layerId,
						{...(text && {text}), ...(html && {html})},
					] as const)
				: null;
		})
		.filter(isNonNullable);
	return Object.fromEntries(entries);
};

export const layerAttributionPartsSelector: Selector<
	MapState,
	LayerAttributionsParts
> = createSelector([layersSelector], reduceLayersToAttributionParts);

export const getVisibleLayerAttributionParts = (
	visibleLayers: string[] | undefined,
	layerAttributionParts: LayerAttributionsParts,
): LayerAttributionsParts => {
	if (visibleLayers === undefined) {
		return {};
	}

	const entries = unique(visibleLayers)
		.map((layerId) =>
			mapNonNullable(
				layerAttributionParts[layerId],
				(parts) => [layerId, parts] as const,
			),
		)
		.filter(isNonNullable);
	return Object.fromEntries(entries);
};

/**
 * Attribution parts of the visible layers, in visible-layer order. A layer
 * appears only if it sets `attribution` and/or `dangerouslySetAttributionHtml`.
 */
export const visibleLayerAttributionPartsSelector: Selector<
	MapState,
	LayerAttributionsParts
> = createSelector(
	[visibleLayersSelector, layerAttributionPartsSelector],
	getVisibleLayerAttributionParts,
);

export type LayerLegends = {[layerId: string]: string};

export const reduceLayersToLegends = (
	layers: MapState["layers"] = {},
): LayerLegends => {
	const entries = Object.entries(layers)
		.map(([layerId, layer]) =>
			mapNonNullable(
				layer?.metaData?.legend,
				(legend) => [layerId, legend] as const,
			),
		)
		.filter(isNonNullable);
	return Object.fromEntries(entries);
};

export const reduceToLayersWithLegends = (layers: MapState["layers"] = {}) => {
	const entries = Object.entries(layers).filter(
		([_, layer]) => layer?.metaData?.legend,
	);
	return Object.fromEntries(entries);
};

export const reduceToLayersWithMiniLegends = (
	layers: MapState["layers"] = {},
) => {
	const entries = Object.entries(layers).filter(
		([_, layer]) => layer?.metaData?.miniLegend,
	);
	return Object.fromEntries(entries);
};

export const layersWithLegendsSelector: Selector<
	MapState,
	Record<string, LayerState>
> = createSelector(layersSelector, reduceToLayersWithLegends);

export const layersWithMiniLegendsSelector: Selector<
	MapState,
	Record<string, LayerState>
> = createSelector(layersSelector, reduceToLayersWithMiniLegends);

export const visibleLayersWithLegendsSelector: Selector<
	MapState,
	Record<string, LayerState>
> = createSelector(
	[visibleLayersSelector, layersWithLegendsSelector],
	reduceByKeys,
);
export const visibleLayersWithMiniLegendsSelector: Selector<
	MapState,
	Record<string, LayerState>
> = createSelector(
	[visibleLayersSelector, layersWithMiniLegendsSelector],
	reduceByKeys,
);
