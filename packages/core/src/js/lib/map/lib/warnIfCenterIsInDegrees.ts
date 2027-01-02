import {fromLonLat, getUserProjection} from "ol/proj";

import {isDevelopment} from "@/lib/helpers/isDevelopment";

/** Below this zoom level, a map around [0, 0] can be what the host wants. */
const MIN_ZOOM = 5;

/**
 * A center in degrees is the most common reason for an empty map: read as
 * metres, every place on earth is within 180 m of [0, 0].
 */
export function warnIfCenterIsInDegrees(
	view: Record<string, unknown> | undefined,
) {
	const center = view?.center;
	if (!Array.isArray(center) || !isDevelopment() || getUserProjection()) {
		return;
	}

	const projection = view?.projection;
	const projectionCode =
		typeof projection === "string"
			? projection
			: typeof projection === "object" &&
				  projection !== null &&
				  "getCode" in projection &&
				  typeof (projection as {getCode?: unknown}).getCode ===
						"function"
				? (projection as {getCode: () => unknown}).getCode()
				: undefined;
	if (
		typeof projectionCode === "string" &&
		projectionCode.toUpperCase() !== "EPSG:3857"
	) {
		return;
	}

	const [x, y] = center as unknown[];
	if (
		typeof x === "number" &&
		typeof y === "number" &&
		(x !== 0 || y !== 0) &&
		Math.abs(x) <= 180 &&
		Math.abs(y) <= 90 &&
		typeof view?.zoom === "number" &&
		view.zoom >= MIN_ZOOM
	) {
		const metres = fromLonLat([x, y]).map(Math.round).join(", ");
		console.warn(
			`[mapsight] The map center [${x}, ${y}] looks like degrees, but is read as metres (EPSG:3857). In metres it is [${metres}]. Convert it with fromLonLat() from "ol/proj", or call useGeographic() before creating the map.`,
		);
	}
}
