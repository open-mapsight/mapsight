import type {Options} from "@mapsight/core/lib/map/state";

/** Duration of map navigation in milliseconds. Explicit zero disables animation. */
export const DEFAULT_MAP_ANIMATION_DURATION = 300;
/** Maximum fit zoom in Mapsight's 256-pixel zoom convention. */
export const DEFAULT_FIT_MAX_ZOOM = 17;
/** Automatic feature fits leave room for markers in small viewports. */
export const DEFAULT_FEATURE_FIT_PADDING = [32, 32, 32, 32] as const;

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

/** Normalize source configuration without applying automatic padding to explicit fits. */
export function resolveFeatureFitOptions(options?: Options, keepZoom = false) {
	const padding: unknown = options?.padding;
	const duration: unknown = options?.duration;
	const maxZoom: unknown = options?.maxZoom;
	const minResolution: unknown = options?.minResolution;
	return {
		duration:
			isFiniteNumber(duration) && duration >= 0
				? duration
				: DEFAULT_MAP_ANIMATION_DURATION,
		maxZoom: isFiniteNumber(maxZoom) ? maxZoom : DEFAULT_FIT_MAX_ZOOM,
		minResolution:
			isFiniteNumber(minResolution) && minResolution > 0
				? minResolution
				: undefined,
		keepZoom:
			typeof options?.keepZoom === "boolean"
				? options.keepZoom
				: keepZoom,
		skipIfInView: options?.skipIfInView !== false,
		padding:
			Array.isArray(padding) &&
			padding.length === 4 &&
			padding.every(isFiniteNumber)
				? [...padding]
				: [...DEFAULT_FEATURE_FIT_PADDING],
	};
}
