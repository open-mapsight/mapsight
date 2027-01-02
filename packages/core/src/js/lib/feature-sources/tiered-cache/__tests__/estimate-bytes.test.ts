import {describe, expect, it} from "vitest";

import {
	CALIBRATED_MIN_JSON_LENGTH,
	DEFAULT_BYTES_PER_JSON_CHAR,
	GEOMETRY_CLASS_BASE_MULTIPLIERS,
	TWO_BYTE_STRING_CHAR_OVERHEAD,
	analyzeTieredFeatureSourceBytes,
	estimateTieredFeatureSourceBytes,
	estimateTieredFeatureSourcesStateBytes,
} from "@/lib/feature-sources/tiered-cache/estimate-bytes";
import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";

function makePoints(count: number, labelPrefix = "point"): FeatureSourceData {
	return {
		type: "FeatureCollection",
		features: Array.from({length: count}, (_, i) => ({
			id: `p-${i}`,
			type: "Feature" as const,
			properties: {
				name: `${labelPrefix}-${i}-description-padding-abcdefghij`,
				category: "amenity",
			},
			geometry: {
				type: "Point" as const,
				coordinates: [10 + i * 0.001, 52 + i * 0.001],
			},
		})),
	};
}

function makeLines(count: number, verticesPerLine = 20): FeatureSourceData {
	return {
		type: "FeatureCollection",
		features: Array.from({length: count}, (_, i) => ({
			id: `l-${i}`,
			type: "Feature" as const,
			properties: {name: `route-${i}`},
			geometry: {
				type: "LineString" as const,
				coordinates: Array.from({length: verticesPerLine}, (_, v) => [
					10 + v * 0.001,
					52 + i * 0.001,
				]),
			},
		})),
	};
}

describe("estimate-bytes (tiered-cache)", () => {
	it("returns zero for null, undefined, or unserializable payloads", () => {
		expect(estimateTieredFeatureSourceBytes(null)).toBe(0);
		expect(estimateTieredFeatureSourceBytes(undefined)).toBe(0);

		const cyclic: Record<string, unknown> = {type: "FeatureCollection"};
		cyclic.self = cyclic;
		expect(estimateTieredFeatureSourceBytes(cyclic)).toBe(0);
	});

	it("uses uncalibrated geometry-class/default fallback below 20k JSON chars", () => {
		const small = makePoints(3);
		const result = analyzeTieredFeatureSourceBytes(small);
		expect(result.jsonLength).toBeLessThan(CALIBRATED_MIN_JSON_LENGTH);
		expect(result.geometryClass).toBe("point");
		expect(result.calibrated).toBe(false);
		expect(result.twoByteStringChars).toBe(0);
		expect(result.bytes).toBe(
			Math.round(
				result.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point,
			),
		);

		const unknownShape = {type: "FeatureCollection" as const, features: []};
		const unknownRes = analyzeTieredFeatureSourceBytes(unknownShape);
		expect(unknownRes.geometryClass).toBe("unknown");
		expect(unknownRes.bytes).toBe(
			Math.round(unknownRes.jsonLength * DEFAULT_BYTES_PER_JSON_CHAR),
		);
	});

	it("applies calibrated V8 multipliers for point, line, and mixed collections", () => {
		const largePoints = makePoints(300);
		const pointEst = analyzeTieredFeatureSourceBytes(largePoints);
		expect(pointEst.calibrated).toBe(true);
		expect(pointEst.geometryClass).toBe("point");
		expect(pointEst.twoByteStringChars).toBe(0);
		expect(pointEst.bytes).toBe(
			Math.round(
				pointEst.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point,
			),
		);

		const largeLines = makeLines(60, 25);
		const lineEst = analyzeTieredFeatureSourceBytes(largeLines);
		expect(lineEst.calibrated).toBe(true);
		expect(lineEst.geometryClass).toBe("line");
		expect(lineEst.bytes).toBe(
			Math.round(
				lineEst.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.line,
			),
		);

		const mixed: FeatureSourceData = {
			type: "FeatureCollection",
			features: [
				...(largePoints.features?.slice(0, 150) ?? []),
				...(largeLines.features?.slice(0, 30) ?? []),
			],
		};
		const mixedEst = analyzeTieredFeatureSourceBytes(mixed);
		expect(mixedEst.geometryClass).toBe("collection");
		expect(mixedEst.calibrated).toBe(true);
		expect(mixedEst.bytes).toBe(
			Math.round(
				mixedEst.jsonLength *
					GEOMETRY_CLASS_BASE_MULTIPLIERS.collection,
			),
		);
	});

	it("adds two-byte V8 string overhead for non-Latin-1 feature properties", () => {
		const latin = makePoints(250, "station");
		const nonLatin = makePoints(250, "stati\u2014on");

		const latinEst = analyzeTieredFeatureSourceBytes(latin);
		const nonLatinEst = analyzeTieredFeatureSourceBytes(nonLatin);

		expect(latinEst.twoByteStringChars).toBe(0);
		expect(nonLatinEst.twoByteStringChars).toBeGreaterThan(0);
		expect(nonLatinEst.bytes).toBe(
			Math.round(
				nonLatinEst.jsonLength * GEOMETRY_CLASS_BASE_MULTIPLIERS.point +
					nonLatinEst.twoByteStringChars *
						TWO_BYTE_STRING_CHAR_OVERHEAD,
			),
		);
		expect(nonLatinEst.bytes).toBeGreaterThan(latinEst.bytes);
	});

	it("memoizes estimates by immutable FeatureSourceData reference", () => {
		const data = makePoints(250);
		const first = analyzeTieredFeatureSourceBytes(data);
		const second = analyzeTieredFeatureSourceBytes(data);
		expect(second).toBe(first);
	});

	it("sums estimates across loaded feature sources in state", () => {
		const a = makePoints(10);
		const b = makeLines(5, 8);
		const state: FeatureSourcesState = {
			a: {
				type: "xhr-json",
				url: "/a.geojson",
				data: a,
				lastUpdate: 1,
				lastActionType: "DATA_LOADED",
			},
			b: {
				type: "xhr-json",
				url: "/b.geojson",
				data: b,
				lastUpdate: 1,
				lastActionType: "DATA_LOADED",
			},
			empty: {
				type: "xhr-json",
				url: "/empty.geojson",
				data: null,
				lastUpdate: null,
				lastActionType: null,
			},
		};

		expect(estimateTieredFeatureSourcesStateBytes(state)).toBe(
			estimateTieredFeatureSourceBytes(a) +
				estimateTieredFeatureSourceBytes(b),
		);
	});
});
