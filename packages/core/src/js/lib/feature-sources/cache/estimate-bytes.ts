import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {Feature} from "@/types";

/**
 * Minimum JSON character length for applying the calibrated V8 L0 heap model.
 * Below this threshold, ratios are noisy and fall back to geometry-class or
 * default multipliers.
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
 * Empirical Chromium/V8 L0 retained heap multipliers per JSON character by
 * geometry class (Latin-1 baseline).
 */
export const GEOMETRY_CLASS_BASE_MULTIPLIERS = {
	point: 1.01,
	line: 1.41,
	collection: 1.141,
} as const;

export type FeatureSourceGeometryClass =
	"point" | "line" | "collection" | "unknown";

export type FeatureSourceBytesEstimate = {
	bytes: number;
	jsonLength: number;
	geometryClass: FeatureSourceGeometryClass;
	twoByteStringChars: number;
	calibrated: boolean;
};

const EMPTY_ESTIMATE: FeatureSourceBytesEstimate = {
	bytes: 0,
	jsonLength: 0,
	geometryClass: "unknown",
	twoByteStringChars: 0,
	calibrated: false,
};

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

function classifyFeatureSourceGeometry(
	data: unknown,
): FeatureSourceGeometryClass {
	if (!isRecord(data)) {
		return "unknown";
	}

	if (Array.isArray(data.features)) {
		let hasPoint = false;
		let hasLine = false;

		for (let i = 0; i < data.features.length; i += 1) {
			const feature: unknown = data.features[i];
			if (!isRecord(feature)) {
				continue;
			}
			const geometry = feature.geometry;
			if (!isRecord(geometry)) {
				continue;
			}
			const kind = classifyGeometryType(geometry.type);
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

	if (data.type === "Feature" && isRecord(data.geometry)) {
		return classifyGeometryType(data.geometry.type) ?? "unknown";
	}

	return classifyGeometryType(data.type) ?? "unknown";
}

function hasNonLatin1CodeUnit(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		if (value.charCodeAt(i) > 0xff) {
			return true;
		}
	}
	return false;
}

function twoByteLength(value: string): number {
	return hasNonLatin1CodeUnit(value) ? value.length : 0;
}

/**
 * Sum the lengths of all strings (values and object keys) that V8 stores as
 * two-byte strings, mirroring what `JSON.stringify` serializes.
 *
 * Uses an explicit stack instead of recursion, so arbitrarily deep payloads are
 * fully counted without a depth cap or call-stack overflow. Ancestor tracking
 * (enter/exit frames) skips cycles while still counting shared, non-cyclic
 * references once per occurrence, matching their repeated JSON serialization.
 */
function countTwoByteStringChars(root: unknown): number {
	if (typeof root === "string") {
		return twoByteLength(root);
	}
	if (typeof root !== "object" || root === null) {
		return 0;
	}

	// `exit` frames pop an object off the ancestor chain once its children are done.
	type Frame = {value: object; exit: boolean};
	const ancestors = new Set<object>();
	const stack: Frame[] = [{value: root, exit: false}];
	let total = 0;

	const visitChild = (child: unknown): void => {
		if (typeof child === "string") {
			total += twoByteLength(child);
		} else if (
			typeof child === "object" &&
			child !== null &&
			!ancestors.has(child)
		) {
			stack.push({value: child, exit: false});
		}
	};

	while (stack.length > 0) {
		const frame = stack.pop()!;
		const {value} = frame;
		if (frame.exit) {
			ancestors.delete(value);
			continue;
		}
		if (ancestors.has(value)) {
			continue;
		}
		ancestors.add(value);
		stack.push({value, exit: true});

		if (Array.isArray(value)) {
			for (let i = value.length - 1; i >= 0; i -= 1) {
				visitChild(value[i] as unknown);
			}
			continue;
		}

		const record = value as Record<string, unknown>;
		for (const key of Object.keys(record)) {
			const propValue = record[key];
			if (
				propValue === undefined ||
				typeof propValue === "function" ||
				typeof propValue === "symbol"
			) {
				continue;
			}
			total += twoByteLength(key);
			visitChild(propValue);
		}
	}

	return total;
}

/**
 * Analyze a GeoJSON feature-source payload using the Chromium/V8 L0 retained
 * heap model:
 *
 * `heapL0 / jsonLength ≈ classBase[class] + 1.01 × (twoByteStringChars / jsonLength)`
 *
 * Payloads shorter than {@link CALIBRATED_MIN_JSON_LENGTH} characters or with
 * an unrecognized geometry class fall back to the geometry-class multiplier (or
 * {@link DEFAULT_BYTES_PER_JSON_CHAR} when unknown).
 */
export function analyzeFeatureSourceBytes(
	data: FeatureSourceData | Feature | null | undefined,
): FeatureSourceBytesEstimate {
	if (!data) {
		return {...EMPTY_ESTIMATE};
	}

	try {
		const serialized = JSON.stringify(data);
		if (typeof serialized !== "string") {
			return {...EMPTY_ESTIMATE};
		}

		const jsonLength = serialized.length;
		const geometryClass = classifyFeatureSourceGeometry(data);
		const twoByteStringChars = countTwoByteStringChars(data);
		const calibrated =
			jsonLength >= CALIBRATED_MIN_JSON_LENGTH &&
			geometryClass !== "unknown";

		const bytes = calibrated
			? Math.round(
					jsonLength *
						GEOMETRY_CLASS_BASE_MULTIPLIERS[geometryClass] +
						TWO_BYTE_STRING_CHAR_OVERHEAD * twoByteStringChars,
				)
			: Math.round(
					jsonLength *
						(geometryClass !== "unknown"
							? GEOMETRY_CLASS_BASE_MULTIPLIERS[geometryClass]
							: DEFAULT_BYTES_PER_JSON_CHAR),
				);

		return {
			bytes,
			jsonLength,
			geometryClass,
			twoByteStringChars,
			calibrated,
		};
	} catch {
		return {...EMPTY_ESTIMATE};
	}
}

/**
 * Calibrated V8 L0 retained heap estimate in bytes for a feature-source payload.
 */
export function estimateFeatureSourceBytes(
	data: FeatureSourceData | Feature | null | undefined,
): number {
	return analyzeFeatureSourceBytes(data).bytes;
}

/** Sum of L0 payload estimates (feature source `data` only, not whole Redux). */
export function estimateFeatureSourcesStateBytes(
	state: FeatureSourcesState,
): number {
	let total = 0;
	for (const source of Object.values(state)) {
		total += estimateFeatureSourceBytes(source?.data);
	}
	return total;
}
