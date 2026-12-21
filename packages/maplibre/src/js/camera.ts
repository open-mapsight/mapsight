import {
	DEFAULT_FIT_MAX_ZOOM,
	DEFAULT_MAP_ANIMATION_DURATION,
} from "@mapsight/ui-headless/config/map/navigation";
import {
	lonLatToWebMercator,
	webMercatorToLonLat,
} from "@mapsight/ui-headless/helpers/geo";

import type {MapFitOptions} from "@mapsight/core/lib/map/headless-controller";
import type {MapViewState} from "@mapsight/core/lib/map/state";

export type Position = [number, number];
export type Bounds = [number, number, number, number];
export interface Camera {
	center?: Position;
	zoom?: number;
	bearing?: number;
	duration?: number;
}
export interface Constraints {
	minZoom?: number;
	maxZoom?: number;
	maxBounds?: Bounds;
}

// Fallback bounds in MapLibre zoom units when the host supplies no constraints.
const MAPLIBRE_MIN_ZOOM = 0;
const MAPLIBRE_MAX_ZOOM = 22;
const world = 2 * Math.PI * 6378137;
// MapLibre's world is 512 logical pixels wide at zoom 0. Mapsight uses 256.
const zoomFromResolution = (resolution: number) =>
	Math.log2(world / (512 * resolution));
const isPositive = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value > 0;
const isFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);
export function toCamera(view: MapViewState, previous?: MapViewState): Camera {
	const camera: Camera = {};
	if (view.center && view.center !== previous?.center) {
		const [x, y] = view.center;
		if (
			x !== undefined &&
			y !== undefined &&
			Number.isFinite(x) &&
			Number.isFinite(y)
		)
			camera.center = webMercatorToLonLat(x, y);
	}
	if (
		isPositive(view.resolution) &&
		view.resolution !== previous?.resolution
	) {
		camera.zoom = zoomFromResolution(view.resolution);
	} else if (isFiniteNumber(view.zoom) && view.zoom !== previous?.zoom)
		camera.zoom = view.zoom - 1;
	// OL rotates the map clockwise, MapLibre measures the camera's compass heading.
	if (view.rotation !== undefined && view.rotation !== previous?.rotation)
		camera.bearing = (-view.rotation * 180) / Math.PI;
	return camera;
}

export function fromCamera({
	center,
	zoom,
	bearing,
}: Required<Omit<Camera, "duration">>): MapViewState {
	return {
		center: lonLatToWebMercator(...center),
		zoom: Math.round(zoom + 1),
		resolution: world / (512 * 2 ** zoom),
		rotation: (-bearing * Math.PI) / 180,
	};
}

/** Convert a partial camera move into Redux view fields, clamped to zoom limits. */
export function viewFromCamera(
	camera: Camera,
	limits: Constraints = {},
): MapViewState {
	const view: MapViewState = {};
	if (camera.center) {
		const [lon, lat] = camera.center;
		if (Number.isFinite(lon) && Number.isFinite(lat))
			view.center = lonLatToWebMercator(lon, lat);
	}
	if (isFiniteNumber(camera.zoom)) {
		const min = limits.minZoom ?? MAPLIBRE_MIN_ZOOM;
		const max = limits.maxZoom ?? MAPLIBRE_MAX_ZOOM;
		const zoom = Math.max(min, Math.min(max, camera.zoom));
		view.zoom = Math.round(zoom + 1);
		view.resolution = world / (512 * 2 ** zoom);
	}
	if (isFiniteNumber(camera.bearing))
		view.rotation = (-camera.bearing * Math.PI) / 180;
	return view;
}

export function toConstraints(view: MapViewState): Constraints {
	const minZoom = isPositive(view.maxResolution)
		? zoomFromResolution(view.maxResolution)
		: isFiniteNumber(view.minZoom)
			? view.minZoom - 1
			: undefined;
	const maxZoom = isPositive(view.minResolution)
		? zoomFromResolution(view.minResolution)
		: isFiniteNumber(view.maxZoom)
			? view.maxZoom - 1
			: undefined;
	const [west, south, east, north] = view.extent ?? [];
	const maxBounds: Bounds | undefined =
		west === undefined ||
		east === undefined ||
		south === undefined ||
		north === undefined
			? undefined
			: [
					...webMercatorToLonLat(west, south),
					...webMercatorToLonLat(east, north),
				];
	return {minZoom, maxZoom, maxBounds};
}

export type FitOptions = MapFitOptions;

/** Fit unpitched Mercator cameras identically, including asymmetric insets and point extents. */
export function fitCamera(
	bounds: number[],
	options: FitOptions,
	view: MapViewState,
	size: Position,
): Camera | undefined {
	const [x1, y1, x2, y2] = bounds;
	if (
		x1 === undefined ||
		y1 === undefined ||
		x2 === undefined ||
		y2 === undefined ||
		!bounds.every(Number.isFinite) ||
		x1 > x2 ||
		y1 > y2
	)
		return;
	const [top = 0, right = 0, bottom = 0, left = 0] = options.padding ?? [];
	const width = size[0] - left - right;
	const height = size[1] - top - bottom;
	if (width <= 0 || height <= 0) return;
	const angle = view.rotation ?? 0;
	const c = Math.cos(angle),
		s = Math.sin(angle);
	const w = Math.abs(c) * (x2 - x1) + Math.abs(s) * (y2 - y1);
	const h = Math.abs(s) * (x2 - x1) + Math.abs(c) * (y2 - y1);
	const x = (x1 + x2) / 2,
		y = (y1 + y2) / 2;
	const current = isPositive(view.resolution)
		? view.resolution
		: isFiniteNumber(view.zoom)
			? world / (256 * 2 ** view.zoom)
			: undefined;
	if (options.skipIfInView && current && view.center) {
		const dx = x - (view.center[0] ?? 0),
			dy = y - (view.center[1] ?? 0);
		const px = (dx * c + dy * s) / current + (right - left) / 2;
		const py = (dx * s - dy * c) / current + (bottom - top) / 2;
		if (
			Math.abs(px) * 2 + w / current <= width &&
			Math.abs(py) * 2 + h / current <= height
		)
			return;
	}
	const limits = toConstraints(view);
	const upper = Math.min(
		limits.maxZoom ?? MAPLIBRE_MAX_ZOOM,
		options.keepZoom && current
			? zoomFromResolution(current)
			: isPositive(options.minResolution)
				? zoomFromResolution(options.minResolution)
				: (isFiniteNumber(options.maxZoom)
						? options.maxZoom
						: DEFAULT_FIT_MAX_ZOOM) - 1,
	);
	const zoom = Math.max(
		limits.minZoom ?? MAPLIBRE_MIN_ZOOM,
		Math.min(upper, zoomFromResolution(Math.max(w / width, h / height))),
	);
	const resolution = world / (512 * 2 ** zoom);
	const dx = ((right - left) * resolution) / 2,
		dy = ((bottom - top) * resolution) / 2;
	return {
		center: webMercatorToLonLat(x + dx * c + dy * s, y + dx * s - dy * c),
		zoom,
		duration: options.duration ?? DEFAULT_MAP_ANIMATION_DURATION,
	};
}
