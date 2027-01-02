import type {Extent} from "ol/extent";
import {getUserProjection, transform, transformExtent} from "ol/proj";
import type Projection from "ol/proj/Projection";

import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";
import isEqual from "lodash/isEqual";

import {
	calculateViewExtent,
	mapSizeSelector,
	viewResolutionSelector,
	viewRotationSelector,
	viewStateSelector,
} from "@/lib/map/state-selectors";
import type {MapState, MapViewState} from "@/lib/map/types";

export {
	calculateViewExtent,
	getVisibleLayerAttributionParts,
	getVisibleLayerAttributions,
	layerAttributionPartsSelector,
	layerAttributionsSelector,
	layerIdsExternalSwitcherSelector,
	layerIdsIntegratedSwitcherSelector,
	layersSelector,
	layersWithLegendsSelector,
	layersWithMiniLegendsSelector,
	makeFeatureSourceControllerNameFromLayerIdSelector,
	makeFeatureSourceFromLayerIdSelector,
	makeFeatureSourceIdFromLayerIdSelector,
	makeLayerLockedInLayerSwitcherSelector,
	makeLayerSelectionSelector,
	makeLayerTitleSelector,
	makeLayerVisibleSelector,
	mapSizeSelector,
	reduceLayersToAttributionParts,
	reduceLayersToAttributions,
	reduceLayersToLegends,
	reduceToLayersWithLegends,
	reduceToLayersWithMiniLegends,
	viewCenterStateSelector,
	viewResolutionSelector,
	viewRotationSelector,
	viewStateSelector,
	viewZoomSelector,
	viewportAnchorSelector,
	visibleLayerAttributionPartsSelector,
	visibleLayerAttributionsSelector,
	visibleLayersSelector,
	visibleLayersWithLegendsSelector,
	visibleLayersWithMiniLegendsSelector,
} from "@/lib/map/state-selectors";
export type {
	LayerAttributionParts,
	LayerAttributions,
	LayerAttributionsParts,
	LayerLegends,
	MapExtent,
} from "@/lib/map/state-selectors";

/**
 * The Mapsight view is always created in the OpenLayers default projection;
 * a `projection` key in the view state is not passed on to the view.
 */
const VIEW_PROJECTION = "EPSG:3857";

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
		const extent = calculateViewExtent(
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
