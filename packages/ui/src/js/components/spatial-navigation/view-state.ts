import type OlMap from "ol/Map";
import {type ProjectionLike, get as getProjection, transform} from "ol/proj";
import {getDistance} from "ol/sphere";

import {
	type MapCoordinate,
	type ViewProjectionState,
	isUsableView,
} from "@mapsight/core/lib/spatial-navigation/engine";

const GEOGRAPHIC = "EPSG:4326";

/** A usable view plus the projection its coordinates are in. */
export type SpatialViewSnapshot = {
	view: ViewProjectionState;
	/** Projection of `view.center` (the internal view projection). */
	projection: ProjectionLike;
};

/**
 * Read the view exactly as OpenLayers renders it: `View#getState()` already
 * applies view padding and uses the internal view projection, and the frame
 * is drawn around the middle of the map size. Returns `null` before the map
 * has a size or a defined view.
 */
export function readSpatialViewSnapshot(
	map: OlMap | null | undefined,
): SpatialViewSnapshot | null {
	const olView = map?.getView();
	const size = map?.getSize();
	if (!olView || !size || !olView.isDef()) {
		return null;
	}
	const state = olView.getState();
	const view: ViewProjectionState = {
		center: [state.center[0]!, state.center[1]!],
		resolution: state.resolution,
		rotation: state.rotation,
		size: [size[0]!, size[1]!],
	};
	return isUsableView(view)
		? {view, projection: state.projection ?? olView.getProjection()}
		: null;
}

/** Converter from feature data coordinates to view coordinates. */
export function createToViewCoordinate(
	dataProjection: ProjectionLike,
	viewProjection: ProjectionLike,
): (coordinate: MapCoordinate) => MapCoordinate {
	const source = getProjection(dataProjection);
	const target = getProjection(viewProjection);
	if (!source || !target || source === target) {
		return (coordinate) => coordinate;
	}
	return (coordinate) => {
		const [x, y] = transform(
			[coordinate[0], coordinate[1]],
			source,
			target,
		);
		return [x!, y!];
	};
}

/** Great-circle distance in meters between two view coordinates. */
export function geodesicDistance(
	from: MapCoordinate,
	to: MapCoordinate,
	viewProjection: ProjectionLike,
): number {
	return getDistance(
		transform([from[0], from[1]], viewProjection, GEOGRAPHIC),
		transform([to[0], to[1]], viewProjection, GEOGRAPHIC),
	);
}
