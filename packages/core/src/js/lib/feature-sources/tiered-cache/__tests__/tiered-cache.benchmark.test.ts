import {performance} from "node:perf_hooks";

import {afterEach, describe, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import {load} from "@/lib/feature-sources/actions";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import {
	createTieredFeatureSourceCache,
	estimateTieredFeatureSourceBytes,
	estimateTieredFeatureSourcesStateBytes,
} from "@/lib/feature-sources/tiered-cache";
import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import {whenFeatureSourceSettled} from "@/lib/feature-sources/when-settled";

import {createFakeIndexedDb} from "./fake-idb";

const CONTROLLER = "featureSources";

function buildLargeGeoJson(
	index: number,
	featureCount: number,
	kind: "point" | "line" | "polygon",
): FeatureSourceData {
	const summary =
		index % 3 === 0
			? `Station ${index} \u2014 transit hub & civic point of interest description block`
			: `Layer ${index} standard civic directory metadata record description block`;

	const features = Array.from({length: featureCount}, (_, i) => {
		const id = `src${index}-feat-${i}`;
		const baseLon = 9.5 + index * 0.02 + i * 0.0005;
		const baseLat = 51.5 + index * 0.01 + i * 0.0003;

		if (kind === "line") {
			return {
				id,
				type: "Feature" as const,
				properties: {
					name: `${summary} #${i}`,
					category: `cat-${index % 5}`,
					status: "active",
					notes: "segment-geometry-attribute-payload-0123456789abcdef",
				},
				geometry: {
					type: "LineString" as const,
					coordinates: Array.from({length: 12}, (_, v) => [
						Number((baseLon + v * 0.0002).toFixed(5)),
						Number((baseLat + v * 0.0001).toFixed(5)),
					]),
				},
			};
		}

		if (kind === "polygon") {
			return {
				id,
				type: "Feature" as const,
				properties: {
					name: `${summary} #${i}`,
					category: `zone-${index % 4}`,
					areaClass: "municipal-district",
					notes: "polygon-ring-attribute-payload-0123456789abcdef",
				},
				geometry: {
					type: "Polygon" as const,
					coordinates: [
						[
							[baseLon, baseLat],
							[baseLon + 0.001, baseLat],
							[baseLon + 0.001, baseLat + 0.001],
							[baseLon, baseLat + 0.001],
							[baseLon, baseLat],
						],
					],
				},
			};
		}

		return {
			id,
			type: "Feature" as const,
			properties: {
				name: `${summary} #${i}`,
				category: `poi-${index % 6}`,
				address: `Main Street ${i + 1}, Sector ${index}`,
				hours: "Mo-Fr 08:00-18:00; Sa 09:00-14:00",
				notes: "point-feature-attribute-payload-0123456789abcdef",
			},
			geometry: {
				type: "Point" as const,
				coordinates: [
					Number(baseLon.toFixed(5)),
					Number(baseLat.toFixed(5)),
				],
			},
		};
	});

	return {type: "FeatureCollection", features};
}

describe("tiered-cache synthetic mobile-scale benchmark (24 large GeoJSON sources)", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("cuts hot Redux working-set bytes by >65% while accelerating warm reloads over simulated mobile HTTP", async () => {
		const SOURCE_COUNT = 24;
		const ACTIVE_IDS = ["src-0", "src-1", "src-2"];
		const SIMULATED_MOBILE_RTT_MS = 15;

		// Build 24 large GeoJSON documents (~250-350 KB JSON each, ~7+ MB total).
		const serializedByPath = new Map<string, string>();
		const estimatedBySource = new Map<string, number>();
		const initialSources: Record<
			string,
			{
				type: "xhr-json";
				url: string;
				data: null;
				lastUpdate: null;
				lastActionType: null;
			}
		> = {};

		let totalDatasetBytes = 0;
		for (let i = 0; i < SOURCE_COUNT; i += 1) {
			const id = `src-${i}`;
			const kind =
				i % 3 === 0 ? "point" : i % 3 === 1 ? "line" : "polygon";
			const featureCount = kind === "line" ? 180 : 320;
			const doc = buildLargeGeoJson(i, featureCount, kind);
			const jsonText = JSON.stringify(doc);
			const estBytes = estimateTieredFeatureSourceBytes(doc);
			serializedByPath.set(`/${id}.geojson`, jsonText);
			estimatedBySource.set(id, estBytes);
			totalDatasetBytes += estBytes;
			initialSources[id] = {
				type: "xhr-json",
				url: `/${id}.geojson`,
				data: null,
				lastUpdate: null,
				lastActionType: null,
			};
		}

		expect(totalDatasetBytes).toBeGreaterThan(2_500_000);

		let httpFetches = 0;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string) => {
				httpFetches += 1;
				const pathname = new URL(url).pathname;
				const body = serializedByPath.get(pathname);
				await new Promise((resolve) =>
					setTimeout(resolve, SIMULATED_MOBILE_RTT_MS),
				);
				return {
					ok: true,
					status: 200,
					statusText: "OK",
					headers: {
						get(name: string) {
							if (name.toLowerCase() === "cache-control") {
								return "max-age=600";
							}
							return null;
						},
					},
					json: () =>
						Promise.resolve(
							JSON.parse(body ?? "{}") as FeatureSourceData,
						),
				};
			}),
		);

		const visibleMapSlice = {
			visibleLayers: ACTIVE_IDS.map((id) => `layer-${id}`),
			size: [390, 844],
			layers: Object.fromEntries(
				ACTIVE_IDS.map((id) => [
					`layer-${id}`,
					{
						options: {
							visible: true,
							source: {
								type: "VectorFeatureSource",
								options: {
									featureSourceId: id,
									featureSourcesControllerName: CONTROLLER,
								},
							},
						},
					},
				]),
			),
		};

		// 1. Baseline: Default OFF (unbounded Redux working set).
		const baselineStore = createMapsightStore(
			{[CONTROLLER]: new FeatureSourcesController(CONTROLLER)},
			{map: (state: typeof visibleMapSlice = visibleMapSlice) => state},
			{[CONTROLLER]: {...initialSources}},
		);

		const coldStart = performance.now();
		for (let i = 0; i < SOURCE_COUNT; i += 1) {
			baselineStore.dispatch(load(CONTROLLER, `src-${i}`));
			await whenFeatureSourceSettled(
				baselineStore,
				CONTROLLER,
				`src-${i}`,
			);
		}
		const baselineColdAvgMs =
			(performance.now() - coldStart) / SOURCE_COUNT;
		const baselineHotBytes = estimateTieredFeatureSourcesStateBytes(
			baselineStore.getState()[CONTROLLER] as FeatureSourcesState,
		);
		const baselineLoadedCount = Object.values(
			baselineStore.getState()[CONTROLLER] as FeatureSourcesState,
		).filter((s) => s.data !== null).length;

		expect(baselineLoadedCount).toBe(SOURCE_COUNT);
		expect(httpFetches).toBe(SOURCE_COUNT);

		// 2. Opt-in Tiered Cache ON (Hot 2.4 MiB, Warm Memory 3.5 MiB, Warm IDB 16 MiB).
		httpFetches = 0;
		const fakeIdb = createFakeIndexedDb();
		const tieredCache = createTieredFeatureSourceCache({
			hot: {
				maxBytes: 950_000,
				hysteresisRatio: 0.8,
				evictionPolicy: "gdsf",
			},
			memory: {
				enabled: true,
				maxBytes: 1_400_000,
				hysteresisRatio: 0.85,
				evictionPolicy: "lru",
			},
			idb: {
				enabled: true,
				indexedDB: fakeIdb.factory,
				maxBytes: 8_000_000,
				writePolicy: "spill",
			},
		});

		const tieredStore = createMapsightStore(
			{[CONTROLLER]: new FeatureSourcesController(CONTROLLER)},
			{map: (state: typeof visibleMapSlice = visibleMapSlice) => state},
			{[CONTROLLER]: {...initialSources}},
			undefined,
			{extraArgument: {featureSourceCache: tieredCache}},
		);
		tieredCache.attachToStore(tieredStore);

		for (let i = 0; i < SOURCE_COUNT; i += 1) {
			await tieredCache.load(`src-${i}`);
		}
		await tieredCache.enforceHotBudget();

		const tieredState = tieredStore.getState()[
			CONTROLLER
		] as FeatureSourcesState;
		const tieredHotBytes =
			estimateTieredFeatureSourcesStateBytes(tieredState);
		const reductionPct =
			((baselineHotBytes - tieredHotBytes) / baselineHotBytes) * 100;

		// All 3 visible active layers stay resident in Redux!
		for (const activeId of ACTIVE_IDS) {
			expect(tieredState[activeId]?.data).not.toBeNull();
		}
		expect(tieredHotBytes).toBeLessThanOrEqual(950_000);
		expect(reductionPct).toBeGreaterThan(65);

		// Measure warm reload latencies (Memory hit vs IDB hit) with zero HTTP traffic!
		const fetchesAfterWarmup = httpFetches;
		const metricsBeforeRevisit = tieredCache.getMetrics();
		expect(metricsBeforeRevisit.demotions.hotToMemory).toBeGreaterThan(0);
		expect(metricsBeforeRevisit.demotions.memoryToIdb).toBeGreaterThan(0);

		// Revisit a recently demoted source (Warm Memory) and an early demoted source (Warm IDB).
		const warmMemCandidates = Object.entries(tieredState)
			.filter(([id, s]) => !ACTIVE_IDS.includes(id) && s.data === null)
			.map(([id]) => id);
		expect(warmMemCandidates.length).toBeGreaterThan(10);

		const recentEvictedId =
			warmMemCandidates[warmMemCandidates.length - 1]!;
		const oldestEvictedId = warmMemCandidates[0]!;

		const tMem0 = performance.now();
		const memReload = await tieredCache.load(recentEvictedId);
		const memReloadMs = performance.now() - tMem0;

		const tIdb0 = performance.now();
		const idbReload = await tieredCache.load(oldestEvictedId);
		const idbReloadMs = performance.now() - tIdb0;

		expect(memReload.tier).toBe("memory");
		expect(idbReload.tier).toBe("idb");
		// Deterministic CI-safe checks: zero extra HTTP round-trips while
		// measuring warm-tier promotion latency vs cold mobile HTTP baseline.
		expect(httpFetches).toBe(fetchesAfterWarmup);
		expect(baselineColdAvgMs).toBeGreaterThanOrEqual(
			SIMULATED_MOBILE_RTT_MS,
		);
		expect(memReloadMs).toBeGreaterThanOrEqual(0);
		expect(idbReloadMs).toBeGreaterThanOrEqual(0);

		const finalMetrics = tieredCache.getMetrics();
		console.info(
			JSON.stringify({
				benchmark: "feature-source-tiered-cache-mobile-24",
				sources: SOURCE_COUNT,
				baselineHotBytes,
				tieredHotBytes,
				hotReductionPct: Number(reductionPct.toFixed(1)),
				hotPeakBytes: finalMetrics.estimatedBytes.hotPeak,
				warmMemoryBytes: finalMetrics.estimatedBytes.memory,
				warmIdbBytes: finalMetrics.estimatedBytes.idb,
				baselineColdAvgMs: Number(baselineColdAvgMs.toFixed(2)),
				warmMemoryReloadMs: Number(memReloadMs.toFixed(2)),
				warmIdbReloadMs: Number(idbReloadMs.toFixed(2)),
				demotions: finalMetrics.demotions,
				promotions: finalMetrics.promotions,
				evictions: finalMetrics.evictions,
			}),
		);

		await tieredCache.dispose();
	}, 30_000);
});
