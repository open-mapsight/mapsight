import type {
	MapsightUiFeature,
	MapsightUiPlace,
	MapsightUiPlacesData,
} from "../types";
import {
	type GeoJsonFeatureLike,
	getGeoJsonFeatureBounds,
} from "./geojson-bounds";

export type {GeoJsonFeatureLike} from "./geojson-bounds";

export type LonLatCoordinate = [number, number];

/** Same mean WGS84 spherical earth radius (meters) as `ol/sphere.DEFAULT_RADIUS`. */
const EARTH_MEAN_RADIUS_METERS = 6371008.8;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Great-circle (haversine) distance in meters between two `[lon, lat]` pairs.
 * Matches `ol/sphere.getDistance` without depending on OpenLayers.
 * Only longitude and latitude (the first two coordinates) are used.
 */
export function haversineDistance(
	c1: readonly number[],
	c2: readonly number[],
	radius = EARTH_MEAN_RADIUS_METERS,
): number {
	const lat1 = toRadians(c1[1] ?? 0);
	const lat2 = toRadians(c2[1] ?? 0);
	const deltaLatBy2 = (lat2 - lat1) / 2;
	const deltaLonBy2 = toRadians((c2[0] ?? 0) - (c1[0] ?? 0)) / 2;
	const a =
		Math.sin(deltaLatBy2) * Math.sin(deltaLatBy2) +
		Math.sin(deltaLonBy2) *
			Math.sin(deltaLonBy2) *
			Math.cos(lat1) *
			Math.cos(lat2);
	return 2 * radius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Pure-JS GeoJSON sort anchor (`[lon, lat]`).
 * Prefers `feature.bbox`, then `Point` coordinates, then bounding-box center
 * of any other GeoJSON geometry type.
 */
export function getGeoJsonFeatureSortAnchor(
	feature: GeoJsonFeatureLike | null | undefined,
): LonLatCoordinate | null {
	const bounds = getGeoJsonFeatureBounds(feature);
	return bounds
		? [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2]
		: null;
}

export type FeatureSortAnchorSelector = (
	feature: MapsightUiFeature,
) => number[] | null | undefined;

export type SortFeaturesByDistanceOptions = {
	/**
	 * Resolves a WGS84 `[lon, lat]` sort anchor for a feature.
	 * Defaults to reading `feature.bbox`, `Point` coordinates, or the geometry extent center.
	 */
	featureAnchorSelector?: FeatureSortAnchorSelector;
};

const defaultFeatureAnchorSelector: FeatureSortAnchorSelector = (feature) =>
	getGeoJsonFeatureSortAnchor(feature);

function findPlaceForSorting(
	sorting: string,
	places: MapsightUiPlacesData,
): MapsightUiPlace | null {
	const sortingKeys = sorting.split(",");
	let entries: MapsightUiPlacesData = places;
	let node:
		| MapsightUiPlace
		| {type: "group"; entries: MapsightUiPlacesData}
		| undefined;

	for (const key of sortingKeys) {
		node = entries[key];
		if (!node) {
			return null;
		}
		if ("entries" in node) {
			entries = node.entries;
		}
	}

	if (node && "x" in node && "y" in node) {
		return node;
	}

	return null;
}

const getSortDistance = (
	placeCoords: LonLatCoordinate,
	anchor: number[] | null | undefined,
) =>
	anchor ? haversineDistance(placeCoords, anchor) : Number.POSITIVE_INFINITY;

/**
 * sorts features by distance
 *
 * Uses spherical (haversine) distance to the selected place.
 */
export default function sortFeaturesByDistance(
	features: Array<MapsightUiFeature>,
	places: MapsightUiPlacesData,
	sorting: null | undefined | string,
	{
		featureAnchorSelector = defaultFeatureAnchorSelector,
	}: SortFeaturesByDistanceOptions = {},
): Array<MapsightUiFeature> {
	if (!sorting) {
		return features;
	}

	const placePointer = findPlaceForSorting(sorting, places);
	if (!placePointer) {
		return features;
	}

	const placeCoords: LonLatCoordinate = [placePointer.x, placePointer.y];
	// The origin is fixed for this sort. Reuse the distance, including Infinity.
	const distances = new Map<MapsightUiFeature["id"], number>();
	const distance = (feature: MapsightUiFeature) => {
		let value = distances.get(feature.id);
		if (value === undefined) {
			value = getSortDistance(
				placeCoords,
				featureAnchorSelector(feature),
			);
			distances.set(feature.id, value);
		}
		return value;
	};

	return features.slice().sort((a, b) => distance(a) - distance(b));
}
