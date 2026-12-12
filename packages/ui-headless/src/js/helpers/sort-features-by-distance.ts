import type {
	MapsightUiFeature,
	MapsightUiPlace,
	MapsightUiPlacesData,
} from "../types";

export type LonLatCoordinate = [number, number];

type GeoJsonGeometryLike = {
	type: string;
	coordinates?: unknown;
	geometries?: GeoJsonGeometryLike[];
};

export type GeoJsonFeatureLike = {
	bbox?: number[];
	geometry?: GeoJsonGeometryLike | null;
};

/** Same mean WGS84 spherical earth radius (meters) as `ol/sphere.DEFAULT_RADIUS`. */
const EARTH_MEAN_RADIUS_METERS = 6371008.8;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Great-circle (haversine) distance in meters between two `[lon, lat]` pairs.
 * Matches `ol/sphere.getDistance` without depending on OpenLayers.
 */
export function haversineDistance(
	c1: readonly [number, number] | readonly number[],
	c2: readonly [number, number] | readonly number[],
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

function isLonLatPair(value: unknown): value is [number, number] {
	return (
		Array.isArray(value) &&
		value.length >= 2 &&
		typeof value[0] === "number" &&
		typeof value[1] === "number" &&
		Number.isFinite(value[0]) &&
		Number.isFinite(value[1])
	);
}

function extendBoundsFromCoords(
	coords: unknown,
	bounds: [number, number, number, number],
): boolean {
	if (!Array.isArray(coords) || coords.length === 0) {
		return false;
	}
	if (typeof coords[0] === "number") {
		if (!isLonLatPair(coords)) {
			return false;
		}
		if (coords[0] < bounds[0]) bounds[0] = coords[0];
		if (coords[1] < bounds[1]) bounds[1] = coords[1];
		if (coords[0] > bounds[2]) bounds[2] = coords[0];
		if (coords[1] > bounds[3]) bounds[3] = coords[1];
		return true;
	}
	let found = false;
	for (const child of coords) {
		if (extendBoundsFromCoords(child, bounds)) {
			found = true;
		}
	}
	return found;
}

function extendBoundsFromGeometry(
	geometry: GeoJsonGeometryLike,
	bounds: [number, number, number, number],
): boolean {
	if (
		geometry.type === "GeometryCollection" &&
		Array.isArray(geometry.geometries)
	) {
		let found = false;
		for (const child of geometry.geometries) {
			if (child && extendBoundsFromGeometry(child, bounds)) {
				found = true;
			}
		}
		return found;
	}
	return extendBoundsFromCoords(geometry.coordinates, bounds);
}

/**
 * Pure-JS GeoJSON sort anchor (`[lon, lat]`).
 * Prefers `feature.bbox`, then `Point` coordinates, then bounding-box center
 * of any other GeoJSON geometry type.
 */
export function getGeoJsonFeatureSortAnchor(
	feature: GeoJsonFeatureLike | null | undefined,
): LonLatCoordinate | null {
	if (!feature) {
		return null;
	}

	if (Array.isArray(feature.bbox) && feature.bbox.every(Number.isFinite)) {
		if (feature.bbox.length === 4) {
			const [minX, minY, maxX, maxY] = feature.bbox as [
				number,
				number,
				number,
				number,
			];
			return [(minX + maxX) / 2, (minY + maxY) / 2];
		}
		if (feature.bbox.length === 6) {
			const [minX, minY, , maxX, maxY] = feature.bbox as [
				number,
				number,
				number,
				number,
				number,
				number,
			];
			return [(minX + maxX) / 2, (minY + maxY) / 2];
		}
	}

	const geometry = feature.geometry;
	if (!geometry) {
		return null;
	}

	if (geometry.type === "Point") {
		return isLonLatPair(geometry.coordinates)
			? [geometry.coordinates[0], geometry.coordinates[1]]
			: null;
	}

	const bounds: [number, number, number, number] = [
		Number.POSITIVE_INFINITY,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
	];
	if (!extendBoundsFromGeometry(geometry, bounds)) {
		return null;
	}
	return [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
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
	const anchorCache = new Map<
		MapsightUiFeature["id"],
		number[] | null | undefined
	>();
	const getAnchor = (feature: MapsightUiFeature) => {
		let anchor = anchorCache.get(feature.id);
		if (anchor === undefined) {
			anchor = featureAnchorSelector(feature);
			anchorCache.set(feature.id, anchor);
		}
		return anchor ?? null;
	};

	return features
		.slice()
		.sort(
			(a, b) =>
				getSortDistance(placeCoords, getAnchor(a)) -
				getSortDistance(placeCoords, getAnchor(b)),
		);
}
