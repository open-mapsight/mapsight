/**
 * Pure screen projection for spatial keyboard navigation.
 *
 * Mirrors the OpenLayers coordinate-to-pixel transform (`ol/Map`
 * `getPixelFromCoordinate`) without needing a rendered frame, so callers can
 * project stops for a view that was just rotated or panned.
 */

/** A coordinate in the projection of the view (for example EPSG:3857). */
export type MapCoordinate = readonly [x: number, y: number];

/** A position in CSS pixels relative to the top left of the map viewport. */
export type ScreenPoint = readonly [x: number, y: number];

/** Width and height of the map viewport in CSS pixels. */
export type ScreenSize = readonly [width: number, height: number];

/** OpenLayers view padding: `[top, right, bottom, left]` in CSS pixels. */
export type ViewPadding = readonly [
	top: number,
	right: number,
	bottom: number,
	left: number,
];

export type ViewProjectionState = {
	/** View centre, in the same projection as the projected coordinates. */
	center: MapCoordinate;
	/** Map units per CSS pixel. */
	resolution: number;
	/** Rotation in radians; positive values rotate the map clockwise (OpenLayers convention). */
	rotation: number;
	/** Viewport size in CSS pixels. */
	size: ScreenSize;
	/**
	 * Pixel at which `center` is drawn. Defaults to the middle of `size`.
	 * OpenLayers view padding moves it, see {@link centerPixelForPadding}.
	 */
	centerPixel?: ScreenPoint;
};

/** Pixel at which the view centre is drawn. */
export function viewCenterPixel(view: ViewProjectionState): ScreenPoint {
	return view.centerPixel ?? [view.size[0] / 2, view.size[1] / 2];
}

/**
 * Pixel at which an OpenLayers view with `padding` draws its centre: the
 * middle of the padded area.
 */
export function centerPixelForPadding(
	size: ScreenSize,
	padding?: ViewPadding | null,
): ScreenPoint {
	const [top, right, bottom, left] = padding ?? [0, 0, 0, 0];
	return [
		left + (size[0] - left - right) / 2,
		top + (size[1] - top - bottom) / 2,
	];
}

/**
 * Project a map coordinate to a viewport pixel, accounting for rotation.
 *
 * Equivalent to the OpenLayers frame transform
 * `compose(t, cx, cy, 1 / resolution, -1 / resolution, -rotation, -center)`.
 */
export function projectToScreen(
	coordinate: MapCoordinate,
	view: ViewProjectionState,
): ScreenPoint {
	const [centerX, centerY] = view.center;
	const [pixelX, pixelY] = viewCenterPixel(view);
	const dx = (coordinate[0] - centerX) / view.resolution;
	const dy = (coordinate[1] - centerY) / view.resolution;
	const cos = Math.cos(view.rotation);
	const sin = Math.sin(view.rotation);
	// Rotate by -rotation, then flip y (map y grows north, screen y grows down).
	const rotatedX = dx * cos + dy * sin;
	const rotatedY = -dx * sin + dy * cos;
	return [pixelX + rotatedX, pixelY - rotatedY];
}

/** Inverse of {@link projectToScreen}. */
export function screenToMap(
	point: ScreenPoint,
	view: ViewProjectionState,
): MapCoordinate {
	const [centerX, centerY] = view.center;
	const [pixelX, pixelY] = viewCenterPixel(view);
	const rotatedX = point[0] - pixelX;
	const rotatedY = pixelY - point[1];
	const cos = Math.cos(view.rotation);
	const sin = Math.sin(view.rotation);
	const dx = rotatedX * cos - rotatedY * sin;
	const dy = rotatedX * sin + rotatedY * cos;
	return [centerX + dx * view.resolution, centerY + dy * view.resolution];
}

/** Whether `point` lies inside the viewport, grown by `margin` pixels. */
export function isOnScreen(
	point: ScreenPoint,
	size: ScreenSize,
	margin = 0,
): boolean {
	return (
		point[0] >= -margin &&
		point[1] >= -margin &&
		point[0] <= size[0] + margin &&
		point[1] <= size[1] + margin
	);
}

/** Whether all fields of the view are finite and usable for projection. */
export function isUsableView(
	view: ViewProjectionState | null | undefined,
): view is ViewProjectionState {
	return (
		!!view &&
		Number.isFinite(view.center[0]) &&
		Number.isFinite(view.center[1]) &&
		Number.isFinite(view.resolution) &&
		view.resolution > 0 &&
		Number.isFinite(view.rotation) &&
		view.size[0] > 0 &&
		view.size[1] > 0
	);
}
