import type {MapsightUiFeature} from "../types";

const EARTH_RADIUS = 6378137;
const MAX_MERCATOR_LAT = 85.05112877980659;

export type GeoExtent = [number, number, number, number];

/** `[west, south, east, north]` from a GeoJSON 2D (4) or 3D (6) bbox. */
export function lonLatBbox(
	bbox: number[] | undefined,
): [number, number, number, number] | null {
	if (!bbox) {
		return null;
	}
	const west = bbox[0];
	const south = bbox[1];
	if (typeof west !== "number" || typeof south !== "number") {
		return null;
	}
	if (bbox.length === 4) {
		const east = bbox[2];
		const north = bbox[3];
		if (typeof east !== "number" || typeof north !== "number") {
			return null;
		}
		return [west, south, east, north];
	}
	if (bbox.length === 6) {
		const east = bbox[3];
		const north = bbox[4];
		if (typeof east !== "number" || typeof north !== "number") {
			return null;
		}
		return [west, south, east, north];
	}
	return null;
}

export function lonLatFromGeometry(
	feature: MapsightUiFeature,
): {lon: number; lat: number} | null {
	const geometry = feature.geometry as
		{type?: string; coordinates?: unknown} | undefined;
	if (geometry?.type === "Point" && Array.isArray(geometry.coordinates)) {
		const lon = geometry.coordinates[0];
		const lat = geometry.coordinates[1];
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
	feature: MapsightUiFeature,
): GeoExtent | null {
	const bbox = lonLatBbox(feature.bbox);
	if (bbox) {
		const [x1, y1] = lonLatToWebMercator(bbox[0], bbox[1]);
		const [x2, y2] = lonLatToWebMercator(bbox[2], bbox[3]);
		return [x1, y1, x2, y2];
	}

	const coords = lonLatFromGeometry(feature);
	if (!coords) {
		return null;
	}
	const [x, y] = lonLatToWebMercator(coords.lon, coords.lat);
	return [x, y, x, y];
}
