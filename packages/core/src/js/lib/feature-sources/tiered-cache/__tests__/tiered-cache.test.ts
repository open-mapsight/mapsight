import {afterEach, describe, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import {set} from "@/lib/base/actions";
import {BaseController} from "@/lib/base/controller";
import {
	addFeature,
	evictFeatureSourceData,
	load,
} from "@/lib/feature-sources/actions";
import {buildDocumentCacheKey} from "@/lib/feature-sources/cache/build-cache-key";
import {FeatureSourcesController} from "@/lib/feature-sources/controller";
import {
	DEFAULT_IDB_NAME,
	DEFAULT_IDB_STORE_NAME,
	type TieredCacheEvent,
	createTieredFeatureSourceCache,
} from "@/lib/feature-sources/tiered-cache";
import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import {whenFeatureSourcesSettled} from "@/lib/feature-sources/when-settled";

import {createFakeIndexedDb} from "./fake-idb";

const CONTROLLER = "featureSources";

function makeCollection(
	prefix: string,
	count: number,
	payloadBytesPerFeature = 80,
): FeatureSourceData {
	const pad = "x".repeat(Math.max(1, payloadBytesPerFeature));
	return {
		type: "FeatureCollection",
		features: Array.from({length: count}, (_, i) => ({
			id: `${prefix}-${i}`,
			type: "Feature" as const,
			properties: {name: `${prefix}-${i}`, detail: pad},
			geometry: {
				type: "Point" as const,
				coordinates: [10 + i * 0.001, 52 + i * 0.001],
			},
		})),
	};
}

function makeXhrSource(url: string) {
	return {
		type: "xhr-json" as const,
		url,
		data: null,
		lastUpdate: null,
		lastActionType: null,
	};
}

function createResponse(
	data: FeatureSourceData | undefined,
	options: {
		status?: number;
		statusText?: string;
		headers?: Record<string, string>;
	} = {},
) {
	const status = options.status ?? 200;
	const headerMap = new Map(
		Object.entries(options.headers ?? {}).map(([k, v]) => [
			k.toLowerCase(),
			v,
		]),
	);
	return {
		ok: status >= 200 && status < 300,
		status,
		statusText:
			options.statusText ?? (status === 304 ? "Not Modified" : "OK"),
		headers: {
			get(name: string) {
				return headerMap.get(name.toLowerCase()) ?? null;
			},
		},
		json: () => Promise.resolve(data),
	};
}

function createTestStore(
	initialSources: Record<string, ReturnType<typeof makeXhrSource>>,
	options: {
		extraArgument?: Record<string, unknown>;
		map?: Record<string, unknown>;
		featureSelections?: Record<string, unknown>;
		list?: Record<string, unknown>;
	} = {},
) {
	return createMapsightStore(
		{
			[CONTROLLER]: new FeatureSourcesController(CONTROLLER),
			map: new BaseController("map"),
			featureSelections: new BaseController("featureSelections"),
			list: new BaseController("list"),
		},
		{},
		{
			[CONTROLLER]: initialSources,
			map: options.map ?? {
				layers: {},
				visibleLayers: [],
				size: [800, 600],
			},
			featureSelections: options.featureSelections ?? {},
			list: options.list ?? {},
		},
		undefined,
		options.extraArgument
			? {extraArgument: options.extraArgument}
			: undefined,
	);
}

describe("createTieredFeatureSourceCache", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("guarantees default-off zero regression when tiered cache is not configured", async () => {
		const idbOpenSpy = vi.fn();
		vi.stubGlobal("indexedDB", {open: idbOpenSpy});

		const datasets: Record<string, FeatureSourceData> = {
			"/a.geojson": makeCollection("a", 20, 200),
			"/b.geojson": makeCollection("b", 20, 200),
			"/c.geojson": makeCollection("c", 20, 200),
		};
		const fetchMock = vi.fn((url: string) => {
			const pathname = new URL(url).pathname;
			return Promise.resolve(createResponse(datasets[pathname]));
		});
		vi.stubGlobal("fetch", fetchMock);

		const store = createTestStore({
			a: makeXhrSource("/a.geojson"),
			b: makeXhrSource("/b.geojson"),
			c: makeXhrSource("/c.geojson"),
		});

		store.dispatch(load(CONTROLLER, "a"));
		store.dispatch(load(CONTROLLER, "b"));
		store.dispatch(load(CONTROLLER, "c"));
		await whenFeatureSourcesSettled(store, CONTROLLER, ["a", "b", "c"]);

		const state = store.getState()[CONTROLLER] as FeatureSourcesState;
		expect(state.a?.data?.features).toHaveLength(20);
		expect(state.b?.data?.features).toHaveLength(20);
		expect(state.c?.data?.features).toHaveLength(20);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(idbOpenSpy).not.toHaveBeenCalled();

		// Local edit protection in reducer for direct evictFeatureSourceData.
		store.dispatch(
			addFeature(CONTROLLER, "a", {
				id: "edited-1",
				type: "Feature",
				properties: {name: "local"},
				geometry: {type: "Point", coordinates: [10, 52]},
			}),
		);
		store.dispatch(evictFeatureSourceData(CONTROLLER, "a"));
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).a?.data,
		).not.toBeNull();

		store.dispatch(evictFeatureSourceData(CONTROLLER, "a", {force: true}));
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).a?.data,
		).toBeNull();
	});

	it("demotes hot -> memory -> IndexedDB -> cold HTTP and promotes back seamlessly while protecting active sources", async () => {
		const fakeIdb = createFakeIndexedDb();
		let clock = 10_000;
		const events: TieredCacheEvent[] = [];

		const dataByPath: Record<string, FeatureSourceData> = {
			"/active.geojson": makeCollection("active", 10, 120),
			"/s1.geojson": makeCollection("s1", 10, 120),
			"/s2.geojson": makeCollection("s2", 10, 120),
			"/s3.geojson": makeCollection("s3", 10, 120),
			"/s4.geojson": makeCollection("s4", 10, 120),
		};
		const fetchCalls: string[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn((url: string) => {
				const pathname = new URL(url).pathname;
				fetchCalls.push(pathname);
				return Promise.resolve(
					createResponse(dataByPath[pathname], {
						headers: {"Cache-Control": "max-age=600"},
					}),
				);
			}),
		);

		// Deterministic fixed 1000 B per collection so budgets are exact.
		const cache = createTieredFeatureSourceCache({
			now: () => (clock += 10),
			estimateBytes: (data) => (data?.features?.length ? 1_000 : 0),
			hot: {
				maxBytes: 2_200,
				hysteresisRatio: 0.95, // target = 2_090 -> keeps at most 2 hot sources
				evictionPolicy: "lru",
			},
			memory: {
				enabled: true,
				maxBytes: 1_100, // keeps 1 warm memory entry, spilling older ones to IDB
				hysteresisRatio: 1,
			},
			idb: {
				enabled: true,
				indexedDB: fakeIdb.factory,
				maxBytes: 3_500, // keeps 3 IDB entries while Memory holds 1
				writePolicy: "spill",
			},
			onEvent(event) {
				events.push(event);
			},
		});

		const store = createTestStore(
			{
				active: makeXhrSource("/active.geojson"),
				s1: makeXhrSource("/s1.geojson"),
				s2: makeXhrSource("/s2.geojson"),
				s3: makeXhrSource("/s3.geojson"),
				s4: makeXhrSource("/s4.geojson"),
			},
			{
				extraArgument: {featureSourceCache: cache},
				map: {
					visibleLayers: ["active-layer"],
					size: [800, 600],
					layers: {
						"active-layer": {
							options: {
								visible: true,
								source: {
									type: "VectorFeatureSource",
									options: {
										featureSourceId: "active",
										featureSourcesControllerName:
											CONTROLLER,
									},
								},
							},
						},
					},
				},
			},
		);

		const detach = cache.attachToStore(store);

		// 1. Load active (visible) + s1 -> both fit in hot (2000 <= 2200).
		await cache.load("active");
		await cache.load("s1");
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).active?.data,
		).not.toBeNull();
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).s1?.data,
		).not.toBeNull();

		// 2. Load s2 -> exceeds hot (3000 > 2200). `active` is visible so s1 demotes Hot -> Memory!
		await cache.load("s2");
		let sources = store.getState()[CONTROLLER] as FeatureSourcesState;
		expect(sources.active?.data).not.toBeNull();
		expect(sources.s2?.data).not.toBeNull();
		expect(sources.s1?.data).toBeNull();
		expect(cache.getMetrics().demotions.hotToMemory).toBe(1);
		expect(cache.getMetrics().evictions.hot).toBe(1);

		// 3. Load s3 -> s2 demotes Hot -> Memory, spilling s1 from Memory -> IDB!
		await cache.load("s3");
		sources = store.getState()[CONTROLLER] as FeatureSourcesState;
		expect(sources.active?.data).not.toBeNull();
		expect(sources.s3?.data).not.toBeNull();
		expect(sources.s2?.data).toBeNull();
		expect(cache.getMetrics().demotions.memoryToIdb).toBeGreaterThanOrEqual(
			1,
		);

		// 4. Reload s2 -> HIT from Warm Memory (0 new HTTP fetches)!
		const fetchesBeforeMemHit = fetchCalls.length;
		const memRes = await cache.load("s2");
		expect(memRes.tier).toBe("memory");
		expect(fetchCalls.length).toBe(fetchesBeforeMemHit);
		expect(cache.getMetrics().hits.memory).toBeGreaterThanOrEqual(1);
		expect(
			cache.getMetrics().promotions.memoryToHot,
		).toBeGreaterThanOrEqual(1);

		// 5. Reload s1 -> HIT from Warm IDB (0 new HTTP fetches), promoted to Memory + Hot!
		const fetchesBeforeIdbHit = fetchCalls.length;
		const idbRes = await cache.load("s1");
		expect(idbRes.tier).toBe("idb");
		expect(fetchCalls.length).toBe(fetchesBeforeIdbHit);
		expect(cache.getMetrics().hits.idb).toBeGreaterThanOrEqual(1);
		expect(
			cache.getMetrics().promotions.idbToMemory,
		).toBeGreaterThanOrEqual(1);
		expect(cache.getMetrics().promotions.idbToHot).toBeGreaterThanOrEqual(
			1,
		);

		// 6. Hot hit on already-resident `active` source -> tier "hot", 0 HTTP fetches.
		const hotRes = await cache.load("active");
		expect(hotRes.tier).toBe("hot");
		expect(cache.getMetrics().hits.hot).toBe(1);

		// 7. Load s4, demote to cold, then reload -> Cold HTTP rehydration!
		await cache.load("s4");
		const demotedCold = await cache.demote("s4", {targetTier: "cold"});
		expect(demotedCold).toBe(true);
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).s4?.data,
		).toBeNull();

		const fetchesBeforeCold = fetchCalls.length;
		const coldRes = await cache.load("s4");
		expect(coldRes.tier).toBe("cold");
		expect(fetchCalls.length).toBe(fetchesBeforeCold + 1);
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).s4?.data,
		).toEqual(dataByPath["/s4.geojson"]);

		// Active visible layer was NEVER evicted at any point.
		expect(
			events.some(
				(e) =>
					e.type === "evict" &&
					e.tier === "hot" &&
					e.sourceId === "active",
			),
		).toBe(false);

		detach();
		await cache.dispose();
	});

	it("respects ref-counted pin() tokens and never evicts pinned sources even under protected overflow", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn((url: string) => {
				const name = new URL(url).pathname.slice(1);
				return Promise.resolve(createResponse(makeCollection(name, 5)));
			}),
		);

		const cache = createTieredFeatureSourceCache({
			estimateBytes: (data) => (data?.features?.length ? 1_000 : 0),
			hot: {maxBytes: 1_500, hysteresisRatio: 1, autoDemoteOnLoad: false},
		});
		const store = createTestStore({
			a: makeXhrSource("/a.geojson"),
			b: makeXhrSource("/b.geojson"),
			c: makeXhrSource("/c.geojson"),
		});
		cache.attachToStore(store);

		const releaseA1 = cache.pin("a", "layer");
		const releaseA2 = cache.pin("a", "modal");
		const releaseB = cache.pin("b");

		await cache.load("a");
		await cache.load("b");
		await cache.load("c");

		// Both a & b are pinned (2000 > 1500) -> only c is evicted; protectedOverflow = true.
		const plan1 = await cache.enforceHotBudget();
		expect(plan1.evictedSourceIds).toEqual(["c"]);
		expect(plan1.protectedOverflow).toBe(true);
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).a?.data,
		).not.toBeNull();
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).b?.data,
		).not.toBeNull();

		// Releasing only one of a's two pins still keeps `a` protected!
		releaseA1();
		expect(cache.getPinnedSourceIds()).toContain("a");
		const plan2 = await cache.enforceHotBudget();
		expect(plan2.evictedSourceIds).toEqual([]);

		// Releasing second pin on `a` allows `a` to be evicted down under budget.
		releaseA2();
		const plan3 = await cache.enforceHotBudget();
		expect(plan3.evictedSourceIds).toEqual(["a"]);
		expect(plan3.protectedOverflow).toBe(false);

		releaseB();
		await cache.dispose();
	});

	it("coalesces concurrent cold requests and isolates per-waiter AbortSignal cancellation", async () => {
		const pendingFetches: Array<{
			signal: AbortSignal | undefined;
			resolve: (data: FeatureSourceData) => void;
			reject: (err: Error) => void;
		}> = [];

		const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
			return new Promise((resolve, reject) => {
				const entry = {
					signal: init?.signal ?? undefined,
					resolve: (data: FeatureSourceData) =>
						resolve(
							createResponse(data, {
								headers: {"Cache-Control": "max-age=300"},
							}),
						),
					reject,
				};
				init?.signal?.addEventListener(
					"abort",
					() => {
						const err = new DOMException("Aborted", "AbortError");
						reject(err);
					},
					{once: true},
				);
				pendingFetches.push(entry);
			});
		});
		vi.stubGlobal("fetch", fetchMock);

		const cache = createTieredFeatureSourceCache();

		// 1. Partial abort: 3 concurrent waiters, waiter 1 aborts -> flight stays alive for waiters 2 & 3!
		const ctrl1 = new AbortController();
		const ctrl2 = new AbortController();
		const ctrl3 = new AbortController();

		const p1 = cache.fetchDocument("/shared.geojson", {
			signal: ctrl1.signal,
		});
		const p2 = cache.fetchDocument("/shared.geojson", {
			signal: ctrl2.signal,
		});
		const p3 = cache.fetchDocument("/shared.geojson", {
			signal: ctrl3.signal,
		});

		await vi.waitFor(() => {
			expect(fetchMock).toHaveBeenCalledTimes(1);
			expect(pendingFetches).toHaveLength(1);
		});

		ctrl1.abort(new DOMException("caller-1 cancelled", "AbortError"));
		await expect(p1).rejects.toMatchObject({name: "AbortError"});
		expect(pendingFetches[0]?.signal?.aborted).toBe(false);

		const body = makeCollection("shared", 3);
		pendingFetches[0]?.resolve(body);

		const [r2, r3] = await Promise.all([p2, p3]);
		expect(r2.data).toEqual(body);
		expect(r3.data).toEqual(body);
		expect(cache.getMetrics().coalescedFlights).toBe(2);
		expect(cache.getMetrics().abortedRequests).toBe(1);

		// 2. Full abort: both waiters abort -> underlying fetch IS aborted!
		const a1 = new AbortController();
		const a2 = new AbortController();
		const f1 = cache.fetchDocument("/cancel-all.geojson", {
			signal: a1.signal,
		});
		const f2 = cache.fetchDocument("/cancel-all.geojson", {
			signal: a2.signal,
		});
		await vi.waitFor(() => {
			expect(fetchMock).toHaveBeenCalledTimes(2);
			expect(pendingFetches).toHaveLength(2);
		});

		a1.abort();
		await expect(f1).rejects.toMatchObject({name: "AbortError"});
		expect(pendingFetches[1]?.signal?.aborted).toBe(false);

		a2.abort();
		await expect(f2).rejects.toMatchObject({name: "AbortError"});
		expect(pendingFetches[1]?.signal?.aborted).toBe(true);

		// 3. Already-aborted signal rejects immediately without starting a fetch.
		const alreadyAborted = new AbortController();
		alreadyAborted.abort();
		await expect(
			cache.fetchDocument("/never.geojson", {
				signal: alreadyAborted.signal,
			}),
		).rejects.toMatchObject({name: "AbortError"});
		expect(fetchMock).toHaveBeenCalledTimes(2);

		await cache.dispose();
	});

	it("supports ETag/Last-Modified 304 revalidation, custom shouldRevalidate TTL hook, and stale-if-error", async () => {
		let clock = 1_000_000;
		let serverVersion = 1;
		let serverFails = false;
		const seenHeaders: Array<Record<string, string>> = [];

		vi.stubGlobal(
			"fetch",
			vi.fn((_url: string, init?: RequestInit) => {
				const headers = (init?.headers ?? {}) as Record<string, string>;
				seenHeaders.push({...headers});

				if (serverFails) {
					return Promise.resolve(
						createResponse(undefined, {
							status: 503,
							statusText: "Service Unavailable",
						}),
					);
				}

				if (
					headers["If-None-Match"] === `"v${serverVersion}"` ||
					headers["If-Modified-Since"] ===
						`Wed, 01 Jan 2027 00:00:0${serverVersion} GMT`
				) {
					return Promise.resolve(
						createResponse(undefined, {
							status: 304,
							headers: {
								ETag: `"v${serverVersion}"`,
								"Cache-Control":
									"max-age=60, stale-if-error=300",
							},
						}),
					);
				}

				return Promise.resolve(
					createResponse(makeCollection(`v${serverVersion}`, 4), {
						status: 200,
						headers: {
							ETag: `"v${serverVersion}"`,
							"Last-Modified": `Wed, 01 Jan 2027 00:00:0${serverVersion} GMT`,
							"Cache-Control": "max-age=60, stale-if-error=300",
						},
					}),
				);
			}),
		);

		let forceRevalidateHook = false;
		const cache = createTieredFeatureSourceCache({
			now: () => clock,
			cold: {
				shouldRevalidate(_entry, ctx) {
					if (forceRevalidateHook) {
						return true;
					}
					return ctx.freshness;
				},
			},
		});

		// Initial cold load -> v1
		const first = await cache.fetchDocument("/places.geojson");
		expect(first.tier).toBe("cold");
		expect(first.data?.features?.[0]?.id).toBe("v1-0");

		// Within max-age -> warm memory hit, no fetch
		clock += 10_000;
		const second = await cache.fetchDocument("/places.geojson");
		expect(second.tier).toBe("memory");
		expect(seenHeaders).toHaveLength(1);

		// Custom shouldRevalidate forces conditional revalidation -> 304 Not Modified!
		forceRevalidateHook = true;
		const third = await cache.fetchDocument("/places.geojson");
		expect(third.revalidated).toBe(true);
		expect(third.tier).toBe("memory");
		expect(seenHeaders[1]?.["If-None-Match"]).toBe('"v1"');
		expect(cache.getMetrics().revalidations.notModified).toBe(1);

		// Origin updates to v2 -> conditional request returns 200 OK with v2!
		serverVersion = 2;
		const fourth = await cache.fetchDocument("/places.geojson");
		expect(fourth.revalidated).toBe(true);
		expect(fourth.tier).toBe("cold");
		expect(fourth.data?.features?.[0]?.id).toBe("v2-0");
		expect(cache.getMetrics().revalidations.refreshed).toBe(1);

		// Expire past max-age while origin returns 503 -> stale-if-error serves cached v2!
		forceRevalidateHook = false;
		clock += 120_000;
		serverFails = true;
		const fifth = await cache.fetchDocument("/places.geojson");
		expect(fifth.data?.features?.[0]?.id).toBe("v2-0");
		expect(cache.getMetrics().revalidations.staleIfError).toBe(1);

		await cache.dispose();
	});

	it("recovers from corrupted IDB records by self-healing and rehydrating from cold HTTP", async () => {
		const fakeIdb = createFakeIndexedDb();
		const freshData = makeCollection("rehydrated", 3);
		const fetchMock = vi.fn(() =>
			Promise.resolve(
				createResponse(freshData, {
					headers: {"Cache-Control": "max-age=300"},
				}),
			),
		);
		vi.stubGlobal("fetch", fetchMock);

		const cache = createTieredFeatureSourceCache({
			memory: {enabled: false},
			idb: {
				enabled: true,
				indexedDB: fakeIdb.factory,
			},
		});

		const key = buildDocumentCacheKey({url: "/corrupt.geojson"});
		// Initialize DB then corrupt the stored entry.
		await cache.put(key, {
			data: makeCollection("seed", 1),
			fetchedAt: Date.now(),
			bytes: 100,
		});
		fakeIdb.setRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, key, {
			schemaVersion: 1,
			key,
			data: {type: "FeatureCollection", features: "BROKEN"},
			fetchedAt: Date.now(),
			bytes: 100,
			lastAccessedAt: Date.now(),
		});

		const result = await cache.fetchDocument("/corrupt.geojson");
		expect(result.tier).toBe("cold");
		expect(result.data).toEqual(freshData);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(cache.getMetrics().corruptedEntriesDropped).toBe(1);
		expect(cache.getMetrics().idbFallbacks).toBe(1);

		await cache.dispose();
	});

	it("prevents pre-purge in-flight responses from resurfacing after invalidate/purge/clear", async () => {
		let resolveFirst!: (data: FeatureSourceData) => void;
		let callCount = 0;
		vi.stubGlobal(
			"fetch",
			vi.fn(() => {
				callCount += 1;
				if (callCount === 1) {
					return new Promise((resolve) => {
						resolveFirst = (data) =>
							resolve(
								createResponse(data, {
									headers: {"Cache-Control": "max-age=600"},
								}),
							);
					});
				}
				return Promise.resolve(
					createResponse(makeCollection("fresh", 2), {
						headers: {"Cache-Control": "max-age=600"},
					}),
				);
			}),
		);

		const cache = createTieredFeatureSourceCache();
		const inflight = cache.fetchDocument("/race.geojson");

		// Purge while the first request is still in flight.
		await cache.purge(["/race.geojson"]);

		// Now the stale pre-purge response completes — it MUST NOT populate the cache!
		resolveFirst(makeCollection("stale", 2));
		await inflight;

		const key = buildDocumentCacheKey({url: "/race.geojson"});
		expect(await cache.get(key)).toBeNull();

		// Subsequent fetch gets the fresh response cleanly.
		const next = await cache.fetchDocument("/race.geojson");
		expect(next.data?.features?.[0]?.id).toBe("fresh-0");

		// Test invalidate and clear across hot + warm tiers.
		const store = createTestStore({
			race: makeXhrSource("/race.geojson"),
		});
		cache.attachToStore(store);
		await cache.load("race");
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).race?.data,
		).not.toBeNull();

		await cache.invalidate("race");
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).race?.data,
		).toBeNull();
		expect(await cache.allKeys()).toEqual([]);

		await cache.load("race");
		await cache.clear({evictHot: true});
		expect(
			(store.getState()[CONTROLLER] as FeatureSourcesState).race?.data,
		).toBeNull();
		expect(await cache.allKeys()).toEqual([]);

		await cache.dispose();
	});

	it("integrates with standard Redux load() thunk, AbortSignal cancellation, and autoPromoteOnVisible", async () => {
		const fakeIdb = createFakeIndexedDb();
		const dataA = makeCollection("alpha", 5, 100);
		const dataB = makeCollection("beta", 5, 100);
		const fetchMock = vi.fn((url: string) => {
			const pathname = new URL(url).pathname;
			return Promise.resolve(
				createResponse(pathname === "/a.geojson" ? dataA : dataB, {
					headers: {"Cache-Control": "max-age=600"},
				}),
			);
		});
		vi.stubGlobal("fetch", fetchMock);

		const cache = createTieredFeatureSourceCache({
			estimateBytes: (data) => (data?.features?.length ? 1_000 : 0),
			hot: {
				maxBytes: 1_200,
				hysteresisRatio: 1,
				autoDemoteOnLoad: true,
				autoPromoteOnVisible: true,
			},
			memory: {enabled: true, maxBytes: 5_000},
			idb: {enabled: true, indexedDB: fakeIdb.factory},
		});

		const store = createTestStore(
			{
				a: makeXhrSource("/a.geojson"),
				b: makeXhrSource("/b.geojson"),
			},
			{
				extraArgument: {featureSourceCache: cache},
				map: {
					visibleLayers: [],
					size: [800, 600],
					layers: {
						"layer-a": {
							options: {
								visible: false,
								source: {
									type: "VectorFeatureSource",
									options: {
										featureSourceId: "a",
										featureSourcesControllerName:
											CONTROLLER,
									},
								},
							},
						},
					},
				},
			},
		);
		cache.attachToStore(store);

		// Dispatch standard core `load()` for a and then b -> a auto-demotes to warm memory!
		store.dispatch(load(CONTROLLER, "a"));
		await whenFeatureSourcesSettled(store, CONTROLLER, ["a"]);
		store.dispatch(load(CONTROLLER, "b"));
		await whenFeatureSourcesSettled(store, CONTROLLER, ["b"]);
		await cache.enforceHotBudget();

		let sources = store.getState()[CONTROLLER] as FeatureSourcesState;
		expect(sources.a?.data).toBeNull();
		expect(sources.b?.data).toEqual(dataB);
		expect(fetchMock).toHaveBeenCalledTimes(2);

		// Make layer-a visible -> autoPromoteOnVisible transparently restores `a` from warm memory with 0 HTTP calls!
		store.dispatch(set(["map", "visibleLayers"], ["layer-a"]));
		await vi.waitFor(() => {
			expect(
				(store.getState()[CONTROLLER] as FeatureSourcesState).a?.data,
			).toEqual(dataA);
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);

		// Standard Redux load() with already-aborted signal leaves source idle without error.
		const aborted = new AbortController();
		aborted.abort();
		await cache.demote("b", {targetTier: "cold", force: true});
		store.dispatch(load(CONTROLLER, "b", {signal: aborted.signal}));
		await new Promise((resolve) => setTimeout(resolve, 10));
		sources = store.getState()[CONTROLLER] as FeatureSourcesState;
		expect(sources.b?.isLoading).toBeFalsy();
		expect(sources.b?.error).toBeUndefined();

		await cache.dispose();
	});

	it("isolates throwing telemetry listeners and resets counters without zeroing live byte gauges", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					createResponse(makeCollection("m", 4), {
						headers: {"Cache-Control": "max-age=600"},
					}),
				),
			),
		);

		const cache = createTieredFeatureSourceCache({
			onEvent() {
				throw new Error("boom in onEvent");
			},
			onMetrics() {
				throw new Error("boom in onMetrics");
			},
		});
		const observed: string[] = [];
		const unsub = cache.subscribe((ev) => {
			observed.push(ev.type);
		});

		await cache.fetchDocument("/metrics.geojson");
		await cache.fetchDocument("/metrics.geojson");

		const beforeReset = cache.getMetrics();
		expect(beforeReset.misses).toBe(1);
		expect(beforeReset.hits.memory).toBe(1);
		expect(beforeReset.estimatedBytes.memory).toBeGreaterThan(0);
		expect(observed).toContain("miss");
		expect(observed).toContain("hit");

		cache.resetMetrics();
		const afterReset = cache.getMetrics();
		expect(afterReset.misses).toBe(0);
		expect(afterReset.hits.total).toBe(0);
		expect(afterReset.estimatedBytes.memory).toBe(
			beforeReset.estimatedBytes.memory,
		);

		unsub();
		await cache.dispose();
	});

	it("works cleanly in SSR when typeof indexedDB === 'undefined'", async () => {
		vi.stubGlobal("indexedDB", undefined);
		const payload = makeCollection("ssr", 4);
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					createResponse(payload, {
						headers: {"Cache-Control": "max-age=300"},
					}),
				),
			),
		);

		const cache = createTieredFeatureSourceCache({
			memory: {enabled: true, maxBytes: 1_000_000},
			idb: {enabled: true},
		});

		const first = await cache.fetchDocument("/ssr.geojson");
		const second = await cache.fetchDocument("/ssr.geojson");
		expect(first.tier).toBe("cold");
		expect(second.tier).toBe("memory");
		expect(second.data).toEqual(payload);
		await cache.dispose();
	});
});
