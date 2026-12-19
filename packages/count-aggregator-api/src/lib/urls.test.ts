import {describe, expect, it} from "vitest";

import type {Resolution, StationType} from "../types.js";
import {
	buildCsvExportUrl,
	buildLastValuesCsvExportUrl,
	buildMultipleLastValuesUrl,
	buildMultipleValuesQueryUrl,
	buildMultipleValuesUrl,
	buildRawValuesCsvExportUrl,
	buildRawValuesUrl,
	buildSingleStationLastValuesUrl,
	buildSingleStationValuesUrl,
	buildStationSumsUrl,
	buildStationsGeoJsonUrl,
	buildStationsUrl,
	buildValuesQueryCsvExportUrl,
} from "./urls.js";

const baseUrl = "https://example.test/msp/public/count-aggregator";

describe("count aggregator URL builders", () => {
	it("builds a multi-station values URL", () => {
		const url = buildMultipleValuesUrl(baseUrl, {
			type: "bicycleSensorTotal",
			from: "2025-01-01",
			to: "2025-01-07",
			resolution: "daily",
			stationIds: [150, 151],
			metrics: ["sum"],
		});

		expect(url).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/values/2025-01-01/2025-01-07/daily?stationIds=150%2C151&metrics=sum",
		);
	});

	it("builds a datetime query values URL", () => {
		const url = buildMultipleValuesQueryUrl(baseUrl, {
			type: "waterLevelSurface",
			from: "2025-06-01 10:00:00",
			to: "2025-06-01 12:00:00",
			resolution: "15min",
			stationIds: [140],
			metrics: ["mean", "min", "max"],
		});

		expect(url).toBe(
			"https://example.test/msp/public/count-aggregator/waterLevelSurface/values?stationIds=140&from=2025-06-01+10%3A00%3A00&to=2025-06-01+12%3A00%3A00&resolution=15min&metrics=mean%2Cmin%2Cmax",
		);
	});

	it("builds a CSV export URL", () => {
		const url = buildCsvExportUrl(baseUrl, {
			type: "bicycleSensorTotal",
			from: "2025-01-01",
			to: "2025-01-07",
			resolution: "daily",
			stationIds: [150],
		});

		expect(url).toContain("format=csv");
		expect(url).toContain("stationIds=150");
	});

	it("builds a last-values URL with optional params", () => {
		const url = buildMultipleLastValuesUrl(baseUrl, {
			type: "bicycleSensorTotal",
			resolution: "monthly",
			stationIds: [150],
			limit: 12,
			startDate: "2024-01-01",
			anchor: "lastDataAt",
		});

		expect(url).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/last-values/monthly?stationIds=150&limit=12&startDate=2024-01-01&anchor=lastDataAt",
		);
	});

	it("builds last-values CSV export URL", () => {
		const url = buildLastValuesCsvExportUrl(baseUrl, {
			type: "bicycleSensorTotal",
			resolution: "daily",
			stationIds: [150],
			limit: 7,
			anchor: "lastDataAt",
			metrics: ["sum"],
		});

		expect(url).toContain("format=csv");
		expect(url).toContain("stationIds=150");
		expect(url).toContain("limit=7");
		expect(url).toContain("anchor=lastDataAt");
		expect(url).toContain("metrics=sum");
	});

	it("builds datetime query CSV export URL", () => {
		const url = buildValuesQueryCsvExportUrl(baseUrl, {
			type: "waterLevelSurface",
			from: "2025-06-01 10:00:00",
			to: "2025-06-01 12:00:00",
			resolution: "15min",
			stationIds: [140],
			metrics: ["mean"],
		});

		expect(url).toContain("format=csv");
		expect(url).toContain("metrics=mean");
	});

	it("builds single-station URLs", () => {
		expect(
			buildSingleStationValuesUrl(baseUrl, {
				type: "bicycleSensorTotal",
				stationId: 150,
				from: "2025-01-01",
				to: "2025-01-07",
				resolution: "daily",
			}),
		).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/150/values/2025-01-01/2025-01-07/daily",
		);

		expect(
			buildSingleStationLastValuesUrl(baseUrl, {
				type: "bicycleSensorTotal",
				stationId: 150,
				resolution: "daily",
				limit: 7,
				anchor: "lastDataAt",
			}),
		).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/150/last-values/daily?limit=7&anchor=lastDataAt",
		);

		expect(buildStationSumsUrl(baseUrl, "bicycleSensorTotal", 150)).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/150/sums",
		);
	});

	it("builds station list and geojson URLs", () => {
		expect(buildStationsUrl(baseUrl, "bicycleSensorTotal")).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/stations",
		);
		expect(buildStationsGeoJsonUrl(baseUrl, "bicycleSensorTotal")).toBe(
			"https://example.test/msp/public/count-aggregator/stations.geojson?type=bicycleSensorTotal",
		);
	});

	it("builds a raw-values URL with station ids only", () => {
		const url = buildRawValuesUrl(baseUrl, {
			type: "bicycleSensorTotal",
			stationIds: [150, 151],
		});

		expect(url).toBe(
			"https://example.test/msp/public/count-aggregator/bicycleSensorTotal/raw-values?stationIds=150%2C151",
		);
	});

	it("builds a range-filtered raw-values CSV URL", () => {
		const url = buildRawValuesCsvExportUrl(baseUrl, {
			type: "waterLevelSurface",
			stationIds: [140],
			from: "2026-06-01 00:00:00",
			to: "2026-06-01 12:00:00",
			limit: 50,
			order: "desc",
		});

		expect(url).toBe(
			"https://example.test/msp/public/count-aggregator/waterLevelSurface/raw-values?stationIds=140&from=2026-06-01+00%3A00%3A00&to=2026-06-01+12%3A00%3A00&limit=50&order=desc&format=csv",
		);
	});

	it("supports relative base URLs for browser apps", () => {
		const relativeBase = "/msp/public/count-aggregator";

		expect(
			buildMultipleLastValuesUrl(relativeBase, {
				type: "bicycleSensorTotal",
				resolution: "daily",
				stationIds: [150],
				limit: 7,
			}),
		).toBe(
			"/msp/public/count-aggregator/bicycleSensorTotal/last-values/daily?stationIds=150&limit=7",
		);

		expect(
			buildLastValuesCsvExportUrl(relativeBase, {
				type: "bicycleSensorTotal",
				resolution: "daily",
				stationIds: [150],
				limit: 7,
			}),
		).toBe(
			"/msp/public/count-aggregator/bicycleSensorTotal/last-values/daily?stationIds=150&limit=7&format=csv",
		);

		expect(
			buildStationsGeoJsonUrl(relativeBase, "bicycleSensorTotal"),
		).toBe(
			"/msp/public/count-aggregator/stations.geojson?type=bicycleSensorTotal",
		);
	});

	it("percent-encodes special characters in dynamic path segments", () => {
		const unsafeType =
			"type/with space?x=1#frag%20" as unknown as StationType;
		const encodedType = encodeURIComponent(unsafeType);

		expect(buildStationsUrl(baseUrl, unsafeType)).toBe(
			`${baseUrl}/${encodedType}/stations`,
		);

		expect(
			buildStationSumsUrl(
				baseUrl,
				unsafeType,
				"150/../../admin" as unknown as number,
			),
		).toBe(`${baseUrl}/${encodedType}/150%2F..%2F..%2Fadmin/sums`);

		expect(
			buildMultipleValuesUrl(baseUrl, {
				type: unsafeType,
				from: "2025-01-01 00:00:00",
				to: "2025-01-07/extra?a=1#b",
				resolution: "daily/raw" as unknown as Resolution,
				stationIds: [150],
			}),
		).toBe(
			`${baseUrl}/${encodedType}/values/2025-01-01%2000%3A00%3A00/2025-01-07%2Fextra%3Fa%3D1%23b/daily%2Fraw?stationIds=150`,
		);

		expect(
			buildMultipleValuesQueryUrl(baseUrl, {
				type: unsafeType,
				from: "2025-01-01 00:00:00",
				to: "2025-01-02 00:00:00",
				resolution: "hourly",
				stationIds: [150],
			}),
		).toBe(
			`${baseUrl}/${encodedType}/values?stationIds=150&from=2025-01-01+00%3A00%3A00&to=2025-01-02+00%3A00%3A00&resolution=hourly`,
		);

		expect(
			buildMultipleLastValuesUrl(baseUrl, {
				type: unsafeType,
				resolution: "15min?foo=bar" as unknown as Resolution,
				stationIds: [150],
			}),
		).toBe(
			`${baseUrl}/${encodedType}/last-values/15min%3Ffoo%3Dbar?stationIds=150`,
		);

		expect(
			buildSingleStationValuesUrl(baseUrl, {
				type: unsafeType,
				stationId: "150#hash" as unknown as number,
				from: "2025-01-01 08:30:00",
				to: "2025-01-01 09:30:00",
				resolution: "hourly%20" as unknown as Resolution,
			}),
		).toBe(
			`${baseUrl}/${encodedType}/150%23hash/values/2025-01-01%2008%3A30%3A00/2025-01-01%2009%3A30%3A00/hourly%2520`,
		);

		expect(
			buildSingleStationLastValuesUrl(baseUrl, {
				type: unsafeType,
				stationId: "150?a=b" as unknown as number,
				resolution: "daily#1" as unknown as Resolution,
			}),
		).toBe(`${baseUrl}/${encodedType}/150%3Fa%3Db/last-values/daily%231`);

		expect(
			buildRawValuesUrl(baseUrl, {
				type: unsafeType,
				stationIds: [150],
			}),
		).toBe(`${baseUrl}/${encodedType}/raw-values?stationIds=150`);
	});
});
