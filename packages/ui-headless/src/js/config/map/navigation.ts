import type {Options} from "@mapsight/core/lib/map/state";

/** Duration of map navigation in milliseconds. Explicit zero disables animation. */
export const DEFAULT_MAP_ANIMATION_DURATION = 300;
/** Maximum fit zoom in Mapsight's 256-pixel zoom convention. */
export const DEFAULT_FIT_MAX_ZOOM = 17;
/** Automatic feature fits leave room for markers in small viewports. */
export const DEFAULT_FEATURE_FIT_PADDING = [32, 32, 32, 32] as const;

/** Normalize source configuration without applying automatic padding to explicit fits. */
export function resolveFeatureFitOptions(options?: Options, keepZoom = false) {
	const padding = options?.padding;
	return {
		duration:
			typeof options?.duration === "number"
				? options.duration
				: DEFAULT_MAP_ANIMATION_DURATION,
		maxZoom:
			typeof options?.maxZoom === "number"
				? options.maxZoom
				: DEFAULT_FIT_MAX_ZOOM,
		minResolution:
			typeof options?.minResolution === "number"
				? options.minResolution
				: undefined,
		keepZoom:
			typeof options?.keepZoom === "boolean"
				? options.keepZoom
				: keepZoom,
		skipIfInView: options?.skipIfInView !== false,
		padding:
			Array.isArray(padding) &&
			padding.length === 4 &&
			padding.every(Number.isFinite)
				? (padding as number[])
				: [...DEFAULT_FEATURE_FIT_PADDING],
	};
}
