import type {Extent} from "ol/extent";
import {getForViewAndSize} from "ol/extent";
import {getUserProjection, transform, transformExtent} from "ol/proj";
import type Projection from "ol/proj/Projection";

import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";
import isEqual from "lodash/isEqual";
import unique from "lodash/uniq";

import {isNonNullable, mapNonNullable} from "@mapsight/lib-js/nonNullable";
import reduceByKeys from "@mapsight/lib-redux/reducers/reduce-by-keys";

import type {
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {FeatureInteractionName} from "@/lib/map/lib/WithFeatureInteractions";
import type {LayerState, MapState, MapViewState} from "@/lib/map/types";
import {isVectorFeatureSource} from "@/lib/map/types";
import type {State} from "@/types";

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

/**
 * The Mapsight view is always created in the OpenLayers default projection;
 * a `projection` key in the view state is not passed on to the view.
 */
const VIEW_PROJECTION = "EPSG:3857";

const viewStateSelector = (state: MapState): MapViewState | undefined => {
	const view = state.view;
	return typeof view === "object" && view !== null ? view : undefined;
};

function projectedCenterFromSnapshot(view: MapViewState | undefined) {
	const snapshot = view?.centerSnapshot;
	return snapshot && isEqual(snapshot.center, view?.center)
		? snapshot.projected
		: undefined;
}

const activeProjection = (
	_state: MapState,
	userProjection: Projection | null,
) => userProjection;

const selectView = createSelector(
	[viewStateSelector, activeProjection],
	(view, userProjection) => {
		const projected = projectedCenterFromSnapshot(view);
		if (!view || !projected) return view;
		const center = userProjection
			? transform(projected, VIEW_PROJECTION, userProjection)
			: projected;
		return isEqual(view.center, center) ? view : {...view, center};
	},
);

/** View state with the center in the active OpenLayers coordinate system. */
export const viewSelector = (state: MapState): MapViewState | undefined =>
	selectView(state, getUserProjection());

/** Center in the active user projection, or EPSG:3857 when none is set. */
export const viewCenterSelector = (state: MapState) =>
	viewSelector(state)?.center;
/** Rounded zoom level. Use {@link viewResolutionSelector} for the exact value. */
export const viewZoomSelector = (state: MapState) =>
	viewStateSelector(state)?.zoom;
/** Rotation in radians; 0 when the view was never rotated. */
export const viewRotationSelector = (state: MapState) =>
	viewStateSelector(state)?.rotation ?? 0;
/** Map units per pixel in view projection (EPSG:3857), never in user projection units. */
export const viewResolutionSelector = (state: MapState) =>
	viewStateSelector(state)?.resolution;

const selectViewExtent = createSelector(
	[
		(state: MapState) => viewStateSelector(state)?.center,
		(state: MapState) =>
			projectedCenterFromSnapshot(viewStateSelector(state)),
		viewResolutionSelector,
		viewRotationSelector,
		mapSizeSelector,
		activeProjection,
	],
	(center, projectedCenter, resolution, rotation, size, userProjection) => {
		const effectiveCenter =
			projectedCenter ??
			(center && userProjection
				? transform(center, userProjection, VIEW_PROJECTION)
				: center);
		if (!effectiveCenter || resolution === undefined || !size) {
			return undefined;
		}
		const extent = getForViewAndSize(
			effectiveCenter,
			resolution,
			rotation,
			size,
		);
		return userProjection
			? transformExtent(extent, VIEW_PROJECTION, userProjection)
			: extent;
	},
	{memoizeOptions: {resultEqualityCheck: isEqual}},
);

/**
 * Visible extent `[minX, minY, maxX, maxY]`, derived from center, resolution,
 * rotation and map size. The result uses the active coordinate system: view
 * projection (EPSG:3857) units, or the user projection when one is set (for
 * example degrees after `useGeographic()` from `ol/proj`), like
 * `view.calculateExtent()`. With a rotated view this is the bounding box of
 * the visible area. `undefined` while center, resolution or size are missing,
 * for example before the map is mounted. Keeps its reference while the extent
 * is unchanged.
 */
export const viewExtentSelector: Selector<MapState, Extent | undefined> = (
	state,
) => selectViewExtent(state, getUserProjection());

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
