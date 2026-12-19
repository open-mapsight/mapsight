import {describe, expect, it} from "vitest";

import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {Feature, Geometry} from "@/types";

import {
	CALIBRATED_MIN_JSON_LENGTH,
	DEFAULT_BYTES_PER_JSON_CHAR,
	GEOMETRY_CLASS_BASE_MULTIPLIERS,
	TWO_BYTE_STRING_CHAR_OVERHEAD,
	analyzeFeatureSourceBytes,
	estimateFeatureSourceBytes,
	estimateFeatureSourcesStateBytes,
} from "./estimate-bytes";

function makePointFeature(id: string, text: string): Feature {
	return {
		id,
		type: "Feature",
		properties: {description: text},
		geometry: {type: "Point", coordinates: [10.123456, 52.654321]},
	};
}

function makeLineFeature(id: string, text: string): Feature {
	return {
		id,
		type: "Feature",
		properties: {name: text},
		geometry: {
			type: "LineString",
			coordinates: [
				[10.0, 52.0],
				[10.1, 52.1],
				[10.2, 52.2],
				[10.3, 52.3],
			],
		},
	};
}

function makePolygonFeature(id: string, text: string): Feature {
	return {
		id,
		type: "Feature",
		properties: {name: text},
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[10.0, 52.0],
					[10.1, 52.0],
					[10.1, 52.1],
					[10.0, 52.1],
					[10.0, 52.0],
				],
			],
		},
	};
}

function makeCollection(features: Feature[]): FeatureSourceData {
	return {
		type: "FeatureCollection",
		features,
	};
}

describe("estimate-bytes calibrated V8 heap estimator", () => {
	it("returns 0 for null, undefined, and unserializable inputs without throwing", () => {
		expect(estimateFeatureSourceBytes(null)).toBe(0);
		expect(estimateFeatureSourceBytes(undefined)).toBe(0);
		expect(analyzeFeatureSourceBytes(null)).toEqual({
			bytes: 0,
			jsonLength: 0,
			geometryClass: "unknown",
			twoByteStringChars: 0,
			calibrated: false,
		});

		const circular: Record<string, unknown> = {type: "FeatureCollection"};
		circular.self = circular;
		expect(
			estimateFeatureSourceBytes(
				circular as unknown as FeatureSourceData,
			),
		).toBe(0);

		const withBigInt = {
			type: "FeatureCollection",
			features: [{id: "a", value: BigInt(1)}],
		} as unknown as FeatureSourceData;
		expect(estimateFeatureSourceBytes(withBigInt)).toBe(0);

		const throwingGetter = Object.defineProperty({}, "features", {
			enumerable: true,
			get() {
				throw new Error("boom");
			},
		}) as unknown as FeatureSourceData;
		expect(estimateFeatureSourceBytes(throwingGetter)).toBe(0);
	});

	it("estimates large Latin-1 point payloads using 1.010x calibrated baseline", () => {
		// Includes Latin-1 extended chars (U+00E4, U+00F6, U+00FC, U+00DF <= 0xFF)
		// which remain one-byte strings in V8.
		const latin1Text = "Straße Ölbrücke München 1234567890 ".repeat(40);
		const data = makeCollection(
			Array.from({length: 25}, (_, i) =>
				makePointFeature(`pt-${i}`, latin1Text),
			),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.jsonLength).toBeGreaterThanOrEqual(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(analysis.geometryClass).toBe("point");
		expect(analysis.twoByteStringChars).toBe(0);
		expect(analysis.calibrated).toBe(true);
		expect(analysis.bytes).toBe(
			Math.round(
				analysis.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point,
			),
		);
		expect(estimateFeatureSourceBytes(data)).toBe(analysis.bytes);
	});

	it("classifies MultiPoint payloads as point", () => {
		const data = makeCollection(
			Array.from({length: 120}, (_, i) => ({
				id: `mp-${i}`,
				type: "Feature" as const,
				properties: {label: "a".repeat(150)},
				geometry: {
					type: "MultiPoint" as const,
					coordinates: [
						[10, 52],
						[11, 53],
					],
				},
			})),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.geometryClass).toBe("point");
		expect(analysis.calibrated).toBe(true);
	});

	it("adds +1.01 bytes per character for strings containing non-Latin-1 code units", () => {
		// Each description contains a typographic en-dash (U+2013 > 0xFF) plus
		// ASCII text so V8 promotes the entire string to two-byte encoding.
		// Using mostly text per feature reproduces the ~1.88x ratio from the doc.
		const twoByteText = `Öffnungszeiten – Mo–Fr 08:00–18:00 ${"a".repeat(2_000)}`;
		const data = makeCollection(
			Array.from({length: 15}, (_, i) =>
				makePointFeature(`poi-${i}`, twoByteText),
			),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.jsonLength).toBeGreaterThanOrEqual(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(analysis.geometryClass).toBe("point");
		expect(analysis.calibrated).toBe(true);
		expect(analysis.twoByteStringChars).toBe(15 * twoByteText.length);
		expect(analysis.bytes).toBe(
			Math.round(
				analysis.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point +
					TWO_BYTE_STRING_CHAR_OVERHEAD * analysis.twoByteStringChars,
			),
		);

		const ratio = analysis.bytes / analysis.jsonLength;
		expect(ratio).toBeGreaterThan(1.8);
		expect(ratio).toBeLessThan(2.0);
	});

	it("counts emoji, CJK values, and non-Latin-1 property keys as two-byte strings", () => {
		const emoji = "🚲".repeat(100); // surrogate pairs: 2 UTF-16 code units each
		const cjk = "東京駅周辺案内図".repeat(100);
		const key = "名前–label";
		const data = makeCollection(
			Array.from({length: 25}, (_, i) => ({
				id: `u-${i}`,
				type: "Feature" as const,
				properties: {[key]: `${emoji}${cjk}`},
				geometry: {type: "Point" as const, coordinates: [10, 52]},
			})),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.calibrated).toBe(true);
		expect(analysis.twoByteStringChars).toBe(
			25 * (key.length + emoji.length + cjk.length),
		);
	});

	it("counts two-byte strings nested far below 64 levels without a depth cap", () => {
		const cjk = "東京駅周辺案内図".repeat(2_750); // 22,000 CJK code units
		const nest = (depth: number, leaf: unknown): unknown => {
			let node: unknown = leaf;
			for (let i = 0; i < depth; i += 1) {
				node = {child: node};
			}
			return node;
		};

		const data = makeCollection([
			{
				id: "deep",
				type: "Feature",
				properties: {nested: nest(70, cjk)},
				geometry: {type: "Point", coordinates: [10, 52]},
			},
		]);
		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.jsonLength).toBeGreaterThanOrEqual(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(analysis.calibrated).toBe(true);
		expect(analysis.twoByteStringChars).toBe(cjk.length);
		expect(analysis.bytes).toBe(
			Math.round(
				analysis.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point +
					TWO_BYTE_STRING_CHAR_OVERHEAD * cjk.length,
			),
		);

		// Much deeper payloads (arrays and objects) are traversed iteratively.
		const veryDeep = makeCollection([
			{
				id: "very-deep",
				type: "Feature",
				properties: {nested: nest(1_000, [cjk, {名前: "x"}])},
				geometry: {type: "Point", coordinates: [10, 52]},
			},
		]);
		expect(analyzeFeatureSourceBytes(veryDeep).twoByteStringChars).toBe(
			cjk.length + "名前".length,
		);
	});

	it("counts shared non-cyclic references once per serialized occurrence", () => {
		const shared = {label: "東京".repeat(10)};
		const data = makeCollection(
			Array.from({length: 3}, (_, i) => ({
				id: `s-${i}`,
				type: "Feature" as const,
				properties: {a: shared, b: shared},
				geometry: {type: "Point" as const, coordinates: [10, 52]},
			})),
		);
		expect(analyzeFeatureSourceBytes(data).twoByteStringChars).toBe(
			6 * shared.label.length,
		);
	});

	it("estimates large line payloads using 1.410x baseline", () => {
		const data = makeCollection(
			Array.from({length: 150}, (_, i) =>
				makeLineFeature(`line-${i}`, "Route segment ".repeat(8)),
			),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.jsonLength).toBeGreaterThanOrEqual(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(analysis.geometryClass).toBe("line");
		expect(analysis.twoByteStringChars).toBe(0);
		expect(analysis.calibrated).toBe(true);
		expect(analysis.bytes).toBe(
			Math.round(
				analysis.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.line,
			),
		);
	});

	it("classifies MultiLineString payloads as line", () => {
		const data = makeCollection(
			Array.from({length: 120}, (_, i) => ({
				id: `ml-${i}`,
				type: "Feature" as const,
				properties: {name: "line".repeat(40)},
				geometry: {
					type: "MultiLineString" as const,
					coordinates: [
						[
							[10, 52],
							[11, 53],
						],
					],
				},
			})),
		);

		const analysis = analyzeFeatureSourceBytes(data);
		expect(analysis.geometryClass).toBe("line");
		expect(analysis.calibrated).toBe(true);
	});

	it("estimates mixed point+line, polygon, and GeometryCollection payloads using 1.141x collection baseline", () => {
		const mixed = makeCollection([
			...Array.from({length: 75}, (_, i) =>
				makePointFeature(`p-${i}`, "p".repeat(150)),
			),
			...Array.from({length: 75}, (_, i) =>
				makeLineFeature(`l-${i}`, "l".repeat(150)),
			),
		]);
		const mixedAnalysis = analyzeFeatureSourceBytes(mixed);
		expect(mixedAnalysis.geometryClass).toBe("collection");
		expect(mixedAnalysis.calibrated).toBe(true);
		expect(mixedAnalysis.bytes).toBe(
			Math.round(
				mixedAnalysis.jsonLength *
					GEOMETRY_CLASS_BASE_MULTIPLIERS.collection,
			),
		);

		const polygons = makeCollection(
			Array.from({length: 120}, (_, i) =>
				makePolygonFeature(`poly-${i}`, "zone".repeat(30)),
			),
		);
		const polyAnalysis = analyzeFeatureSourceBytes(polygons);
		expect(polyAnalysis.geometryClass).toBe("collection");
		expect(polyAnalysis.calibrated).toBe(true);
		expect(polyAnalysis.bytes).toBe(
			Math.round(
				polyAnalysis.jsonLength *
					GEOMETRY_CLASS_BASE_MULTIPLIERS.collection,
			),
		);

		const geomCollection = makeCollection(
			Array.from({length: 100}, (_, i) => ({
				id: `gc-${i}`,
				type: "Feature" as const,
				properties: {note: "n".repeat(150)},
				geometry: {
					type: "GeometryCollection" as const,
					geometries: [
						{type: "Point" as const, coordinates: [10, 52]},
					],
				},
			})),
		);
		expect(analyzeFeatureSourceBytes(geomCollection).geometryClass).toBe(
			"collection",
		);
	});

	it("falls back to class or default multiplier for sub-20,000-character or unknown payloads", () => {
		const smallPoint = makeCollection([
			makePointFeature("small-1", "Tiny – with en-dash"),
		]);
		const smallAnalysis = analyzeFeatureSourceBytes(smallPoint);
		expect(smallAnalysis.jsonLength).toBeLessThan(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(smallAnalysis.geometryClass).toBe("point");
		expect(smallAnalysis.calibrated).toBe(false);
		expect(smallAnalysis.twoByteStringChars).toBeGreaterThan(0);
		// Sub-20k falls back to class multiplier without the noisy two-byte term
		expect(smallAnalysis.bytes).toBe(
			Math.round(
				smallAnalysis.jsonLength *
					GEOMETRY_CLASS_BASE_MULTIPLIERS.point,
			),
		);

		const emptyCollection = makeCollection([]);
		const emptyAnalysis = analyzeFeatureSourceBytes(emptyCollection);
		expect(emptyAnalysis.geometryClass).toBe("unknown");
		expect(emptyAnalysis.calibrated).toBe(false);
		expect(emptyAnalysis.bytes).toBe(
			Math.round(emptyAnalysis.jsonLength * DEFAULT_BYTES_PER_JSON_CHAR),
		);

		// Large payload with null geometries has unknown class -> 1.2x fallback
		const largeUnknown = makeCollection(
			Array.from({length: 150}, (_, i) => ({
				id: `u-${i}`,
				type: "Feature" as const,
				properties: {blob: "x".repeat(150)},
				geometry: null as unknown as Geometry,
			})),
		);
		const largeUnknownAnalysis = analyzeFeatureSourceBytes(largeUnknown);
		expect(largeUnknownAnalysis.jsonLength).toBeGreaterThanOrEqual(
			CALIBRATED_MIN_JSON_LENGTH,
		);
		expect(largeUnknownAnalysis.geometryClass).toBe("unknown");
		expect(largeUnknownAnalysis.calibrated).toBe(false);
		expect(largeUnknownAnalysis.bytes).toBe(
			Math.round(
				largeUnknownAnalysis.jsonLength * DEFAULT_BYTES_PER_JSON_CHAR,
			),
		);
	});

	it("supports single GeoJSON Feature inputs", () => {
		const single = makePointFeature("only", "x".repeat(25_000));
		const analysis = analyzeFeatureSourceBytes(single);
		expect(analysis.geometryClass).toBe("point");
		expect(analysis.calibrated).toBe(true);
		expect(analysis.bytes).toBe(
			Math.round(
				analysis.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point,
			),
		);
	});

	it("sums per-source estimates in estimateFeatureSourcesStateBytes", () => {
		const ptData = makeCollection([makePointFeature("p1", "hello")]);
		const lineData = makeCollection([makeLineFeature("l1", "segment")]);
		const state = {
			points: {
				type: "local" as const,
				data: ptData,
				lastUpdate: 1,
				lastActionType: null,
			},
			lines: {
				type: "local" as const,
				data: lineData,
				lastUpdate: 2,
				lastActionType: null,
			},
			empty: {
				type: "xhr-json" as const,
				data: null,
				lastUpdate: null,
				lastActionType: null,
			},
			gone: undefined,
		} as unknown as FeatureSourcesState;

		expect(estimateFeatureSourcesStateBytes(state)).toBe(
			estimateFeatureSourceBytes(ptData) +
				estimateFeatureSourceBytes(lineData),
		);
	});
});
