import type {MapsightUiFeature} from "../types";
import {
	type GeoExtent,
	type GeoJsonFeatureLike,
	getGeoJsonFeatureBounds,
} from "./geojson-bounds";

export {
	type GeoExtent,
	type GeoJsonFeatureLike,
	getGeoJsonFeatureBounds,
} from "./geojson-bounds";

const EARTH_RADIUS = 6378137;
const MAX_MERCATOR_LAT = 85.05112877980659;

/** `[west, south, east, north]` from a GeoJSON 2D (4) or 3D (6) bbox. */
export function lonLatBbox(
	bbox: number[] | undefined,
): [number, number, number, number] | null {
	return getGeoJsonFeatureBounds({bbox});
}

export function lonLatFromGeometry(
	feature: MapsightUiFeature,
): {lon: number; lat: number} | null {
	const geometry = feature.geometry as
		{type?: string; coordinates?: unknown} | undefined;
	if (geometry?.type === "Point" && Array.isArray(geometry.coordinates)) {
		const lon: unknown = geometry.coordinates[0];
		const lat: unknown = geometry.coordinates[1];
		if (typeof lon === "number" && typeof lat === "number") {
			return {lon, lat};
		}
	}
	const bbox = lonLatBbox(feature.bbox);
	if (bbox) {
		return {lon: (bbox[0] + bbox[2]) / 2, lat: (bbox[1] + bbox[3]) / 2};
	}
	return null;
}

/** Project WGS84 `[lon, lat]` degrees into EPSG:3857 Web Mercator meters. */
export function lonLatToWebMercator(
	lon: number,
	lat: number,
): [number, number] {
	const clampedLat = Math.max(
		-MAX_MERCATOR_LAT,
		Math.min(MAX_MERCATOR_LAT, lat),
	);
	const x = (EARTH_RADIUS * lon * Math.PI) / 180;
	const y =
		EARTH_RADIUS *
		Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI) / 360));
	return [x, y];
}

/** Inverse-project EPSG:3857 Web Mercator `[x, y]` meters into WGS84 `[lon, lat]` degrees. */
export function webMercatorToLonLat(x: number, y: number): [number, number] {
	const lon = (x / EARTH_RADIUS) * (180 / Math.PI);
	const lat =
		(2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) *
		(180 / Math.PI);
	return [lon, lat];
}

/** Web Mercator extent for `animate({bounds})`. Point geometries collapse to a point. */
export function mapExtentFromFeature(
	feature: GeoJsonFeatureLike,
): GeoExtent | null {
	const bbox = getGeoJsonFeatureBounds(feature);
	if (!bbox) return null;
	const [x1, y1] = lonLatToWebMercator(bbox[0], bbox[1]);
	const [x2, y2] = lonLatToWebMercator(bbox[2], bbox[3]);
	return [x1, y1, x2, y2];
}

/** Combine projected extents without flattening large geometry collections. */
export function mapExtentFromFeatures(
	features: readonly GeoJsonFeatureLike[],
): GeoExtent | null {
	let result: GeoExtent | null = null;
	for (const feature of features) {
		const extent = mapExtentFromFeature(feature);
		if (!extent) continue;
		if (!result) result = extent;
		else {
			result[0] = Math.min(result[0], extent[0]);
			result[1] = Math.min(result[1], extent[1]);
			result[2] = Math.max(result[2], extent[2]);
			result[3] = Math.max(result[3], extent[3]);
		}
	}
	return result;
}
