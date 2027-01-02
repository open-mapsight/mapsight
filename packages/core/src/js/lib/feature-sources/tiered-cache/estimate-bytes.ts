import type {
	FeatureSourceGeometryClass,
	TieredByteEstimate,
} from "@/lib/feature-sources/tiered-cache/types";
import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";

/**
 * Minimum JSON character length where the calibrated V8 L0 heap model applies.
 * Below this threshold, ratios are noisy and fall back to class/default ratios.
 */
export const CALIBRATED_MIN_JSON_LENGTH = 20_000;

/** Fallback multiplier when geometry class cannot be determined. */
export const DEFAULT_BYTES_PER_JSON_CHAR = 1.2;

/**
 * Additional V8 L0 retained bytes per character in strings containing at least
 * one non-Latin-1 code unit (`charCode > 0xFF`), which V8 stores as two-byte
 * strings.
 */
export const TWO_BYTE_STRING_CHAR_OVERHEAD = 1.01;

/**
 * Empirical V8 L0 retained heap multipliers per JSON character by geometry
 * class (Latin-1 baseline, including derived `ids` and `featuresById` indexes).
 */
export const GEOMETRY_CLASS_BASE_MULTIPLIERS = {
	point: 1.01,
	line: 1.41,
	collection: 1.141,
} as const;

const EMPTY_ESTIMATE: TieredByteEstimate = {
	bytes: 0,
	jsonLength: 0,
	geometryClass: "unknown",
	twoByteStringChars: 0,
	calibrated: false,
};

const MAX_PROPERTY_DEPTH = 12;

/**
 * Immutable Redux `FeatureSourceData` references are memoized in a WeakMap so
 * repeated hot-budget evaluations across dozens of large sources are O(1).
 */
const estimateMemo = new WeakMap<FeatureSourceData, TieredByteEstimate>();

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function classifyGeometryType(
	type: unknown,
): "point" | "line" | "collection" | null {
	switch (type) {
		case "Point":
		case "MultiPoint":
			return "point";
		case "LineString":
		case "MultiLineString":
			return "line";
		case "Polygon":
		case "MultiPolygon":
		case "GeometryCollection":
			return "collection";
		default:
			return null;
	}
}

function classifyGeometryClass(data: unknown): FeatureSourceGeometryClass {
	if (!isRecord(data)) {
		return "unknown";
	}
	const features = data.features;
	if (!Array.isArray(features)) {
		if (data.type === "Feature" && isRecord(data.geometry)) {
			return classifyGeometryType(data.geometry.type) ?? "unknown";
		}
		return "unknown";
	}

	let hasPoint = false;
	let hasLine = false;
	for (let i = 0; i < features.length; i += 1) {
		const feature: unknown = features[i];
		if (!isRecord(feature) || !isRecord(feature.geometry)) {
			continue;
		}
		const kind = classifyGeometryType(feature.geometry.type);
		if (kind === "collection") {
			return "collection";
		}
		if (kind === "point") {
			hasPoint = true;
		} else if (kind === "line") {
			hasLine = true;
		}
		if (hasPoint && hasLine) {
			return "collection";
		}
	}

	if (hasPoint) {
		return "point";
	}
	if (hasLine) {
		return "line";
	}
	return "unknown";
}

function hasNonLatin1Char(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		if (value.charCodeAt(i) > 0xff) {
			return true;
		}
	}
	return false;
}

function stringTwoByteChars(value: string): number {
	return value.length > 0 && hasNonLatin1Char(value) ? value.length : 0;
}

/**
 * Counts characters belonging to non-Latin-1 (two-byte V8) strings inside
 * feature ids and properties without traversing numeric `geometry.coordinates`
 * arrays. Uses depth-bounded recursion and tracks visited objects only when
 * nested records appear.
 */
function countPropertyTwoByteChars(
	value: unknown,
	depth: number,
	visited: Set<object> | null,
): number {
	if (typeof value === "string") {
		return stringTwoByteChars(value);
	}
	if (
		value === null ||
		typeof value !== "object" ||
		depth >= MAX_PROPERTY_DEPTH
	) {
		return 0;
	}
	if (Array.isArray(value)) {
		if (value.length === 0) {
			return 0;
		}
		// Fast-skip numeric coordinate / numeric attribute arrays.
		const first: unknown = value[0];
		if (typeof first === "number") {
			return 0;
		}
		let total = 0;
		for (let i = 0; i < value.length; i += 1) {
			const item: unknown = value[i];
			if (typeof item === "string") {
				total += stringTwoByteChars(item);
			} else if (item !== null && typeof item === "object") {
				const seen = visited ?? new Set<object>();
				if (!seen.has(item)) {
					seen.add(item);
					total += countPropertyTwoByteChars(item, depth + 1, seen);
				}
			}
		}
		return total;
	}

	const seen = visited ?? new Set<object>();
	if (seen.has(value)) {
		return 0;
	}
	seen.add(value);

	let total = 0;
	for (const [key, propValue] of Object.entries(value)) {
		total += stringTwoByteChars(key);
		if (typeof propValue === "string") {
			total += stringTwoByteChars(propValue);
		} else if (propValue !== null && typeof propValue === "object") {
			total += countPropertyTwoByteChars(propValue, depth + 1, seen);
		}
	}
	return total;
}

function countFeatureCollectionTwoByteChars(data: FeatureSourceData): number {
	const features = data.features;
	if (!Array.isArray(features)) {
		return 0;
	}
	let total = 0;
	for (let i = 0; i < features.length; i += 1) {
		const feature = features[i];
		if (!feature || typeof feature !== "object") {
			continue;
		}
		if (typeof feature.id === "string") {
			total += stringTwoByteChars(feature.id);
		}
		if (feature.properties && typeof feature.properties === "object") {
			total += countPropertyTwoByteChars(feature.properties, 0, null);
		}
	}
	return total;
}

/**
 * Calibrated V8 L0 heap breakdown for one GeoJSON `FeatureSourceData`.
 *
 * Skips numeric `geometry.coordinates` during string scanning and memoizes by
 * object reference in a WeakMap so repeated hot-budget checks are O(1).
 */
export function analyzeTieredFeatureSourceBytes(
	data: FeatureSourceData | null | undefined,
): TieredByteEstimate {
	if (!data) {
		return EMPTY_ESTIMATE;
	}

	const cached = estimateMemo.get(data);
	if (cached) {
		return cached;
	}

	let jsonLength: number;
	try {
		jsonLength = JSON.stringify(data).length;
	} catch {
		return EMPTY_ESTIMATE;
	}
	if (jsonLength === 0) {
		return EMPTY_ESTIMATE;
	}

	const geometryClass = classifyGeometryClass(data);
	const baseMultiplier =
		geometryClass === "unknown"
			? DEFAULT_BYTES_PER_JSON_CHAR
			: GEOMETRY_CLASS_BASE_MULTIPLIERS[geometryClass];

	const calibrated =
		jsonLength >= CALIBRATED_MIN_JSON_LENGTH && geometryClass !== "unknown";
	const twoByteStringChars = calibrated
		? countFeatureCollectionTwoByteChars(data)
		: 0;
	const bytes = Math.round(
		jsonLength * baseMultiplier +
			twoByteStringChars * TWO_BYTE_STRING_CHAR_OVERHEAD,
	);

	const estimate: TieredByteEstimate = {
		bytes,
		jsonLength,
		geometryClass,
		twoByteStringChars,
		calibrated,
	};
	estimateMemo.set(data, estimate);
	return estimate;
}

/** Fast calibrated L0 retained-byte estimate for a single feature source. */
export function estimateTieredFeatureSourceBytes(
	data: FeatureSourceData | null | undefined,
): number {
	return analyzeTieredFeatureSourceBytes(data).bytes;
}

/** Sum of calibrated L0 estimates across all loaded sources in a Redux slice. */
export function estimateTieredFeatureSourcesStateBytes(
	state: FeatureSourcesState | undefined,
	estimator: (
		data: FeatureSourceData | null | undefined,
	) => number = estimateTieredFeatureSourceBytes,
): number {
	if (!state) {
		return 0;
	}
	let total = 0;
	for (const source of Object.values(state)) {
		if (source?.data) {
			total += estimator(source.data);
		}
	}
	return total;
}
