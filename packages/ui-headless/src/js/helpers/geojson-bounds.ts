export type GeoExtent = [number, number, number, number];

type GeoJsonGeometryLike = {
	type: string;
	coordinates?: unknown;
	geometries?: GeoJsonGeometryLike[];
};

export type GeoJsonFeatureLike = {
	bbox?: number[];
	geometry?: GeoJsonGeometryLike | null;
};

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

function extendBoundsFromCoords(coords: unknown, bounds: GeoExtent): boolean {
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
	bounds: GeoExtent,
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

/** WGS84 bounds from a finite 2D or 3D bbox, falling back to the full geometry. */
export function getGeoJsonFeatureBounds(
	feature: GeoJsonFeatureLike | null | undefined,
): GeoExtent | null {
	if (!feature) return null;
	const {bbox, geometry} = feature;
	if (
		bbox &&
		(bbox.length === 4 || bbox.length === 6) &&
		bbox.every(Number.isFinite)
	) {
		const [west, south] = bbox;
		const east = bbox[bbox.length / 2];
		const north = bbox[bbox.length / 2 + 1];
		if (
			west !== undefined &&
			south !== undefined &&
			east !== undefined &&
			north !== undefined
		)
			return [west, south, east, north];
	}
	if (!geometry) return null;
	const bounds: GeoExtent = [Infinity, Infinity, -Infinity, -Infinity];
	return extendBoundsFromGeometry(geometry, bounds) ? bounds : null;
}
