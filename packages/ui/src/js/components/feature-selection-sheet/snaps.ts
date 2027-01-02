/** Viewport fractions used when `featureSelectionInfo.bottomSheetSnaps` is unset or invalid. */
export const DEFAULT_SHEET_SNAP_RATIOS: readonly number[] = [0.5, 0.8];

/** Viewport height for the server render and the hydrating client render. */
export const FALLBACK_VIEWPORT_HEIGHT_PX = 800;

/** Minimum pixel height so the resize handle and details header remain usable. */
export const MIN_SHEET_HEIGHT_PX = 120;

/** Minimum pixel height reserved for the map row above the sheet. */
export const MIN_MAP_HEIGHT_PX = 80;

/** Valid fractions (0–1], ascending and without duplicates, else the defaults. */
export function normalizeSnapRatios(
	ratios: readonly (number | undefined)[] | undefined,
): number[] {
	const valid = (ratios ?? []).filter(
		(ratio): ratio is number =>
			typeof ratio === "number" &&
			Number.isFinite(ratio) &&
			ratio > 0 &&
			ratio <= 1,
	);
	const unique = [...new Set(valid)].sort((a, b) => a - b);
	return unique.length > 0 ? unique : [...DEFAULT_SHEET_SNAP_RATIOS];
}

/** Usable pixel bounds for a sheet sharing `availableHeight` with the map. */
export function snapHeightBounds(availableHeight: number): {
	min: number;
	max: number;
} {
	const safeAvailable = Math.max(0, Math.round(availableHeight));
	const mapReserve = Math.min(
		MIN_MAP_HEIGHT_PX,
		Math.floor(safeAvailable / 3),
	);
	const max = Math.max(0, safeAvailable - mapReserve);
	const min = Math.min(MIN_SHEET_HEIGHT_PX, max);
	return {min, max};
}

/**
 * Ascending pixel snap heights bounded to usable sheet and map space.
 * When `availableHeight` (the layout space shared by the map and sheet) is
 * smaller than `viewportHeight`, snaps scale and clamp to it so host chrome,
 * title bars and mobile browser chrome never clip the sheet or collapse the map.
 */
export function snapHeightsForViewport(
	ratios: readonly number[],
	viewportHeight: number,
	availableHeight?: number,
): number[] {
	const effectiveHeight =
		availableHeight !== undefined &&
		Number.isFinite(availableHeight) &&
		availableHeight >= 0
			? Math.min(viewportHeight, availableHeight)
			: viewportHeight;
	const {min, max} = snapHeightBounds(effectiveHeight);
	const heights = ratios.map((ratio) =>
		Math.max(min, Math.min(max, Math.round(ratio * effectiveHeight))),
	);
	return heights.filter((height, index) => heights.indexOf(height) === index);
}
