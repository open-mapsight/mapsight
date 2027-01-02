import {afterEach, describe, expect, it, vi} from "vitest";

import {
	DEFAULT_IDB_NAME,
	DEFAULT_IDB_STORE_NAME,
	createIndexedDbFeatureSourceCache,
} from "@/lib/feature-sources/tiered-cache/idb-tier";
import type {FeatureSourceData} from "@/lib/feature-sources/types";

import {createFakeIndexedDb} from "./fake-idb";

const sampleData = (tag: string): FeatureSourceData => ({
	type: "FeatureCollection",
	features: [
		{
			id: tag,
			type: "Feature",
			properties: {name: tag},
			geometry: {type: "Point", coordinates: [10, 52]},
		},
	],
});

describe("createIndexedDbFeatureSourceCache", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("round-trips, updates LRU order, evicts by budget, and clears cleanly", async () => {
		const fake = createFakeIndexedDb();
		let tick = 1_000;
		const cache = createIndexedDbFeatureSourceCache({
			indexedDB: fake.factory,
			maxBytes: 250,
			now: () => (tick += 10),
		});

		expect(cache.isAvailable()).toBe(true);

		await cache.put("k1", {
			data: sampleData("a"),
			fetchedAt: 100,
			etag: '"e1"',
			bytes: 100,
		});
		await cache.put("k2", {
			data: sampleData("b"),
			fetchedAt: 200,
			bytes: 100,
		});

		// Touch k1 so k2 becomes least-recently used.
		const hit1 = await cache.get("k1");
		expect(hit1?.tier).toBe("idb");
		expect(hit1?.etag).toBe('"e1"');
		expect(hit1?.data).toEqual(sampleData("a"));

		// Inserting k3 overflows maxBytes (300 > 250) -> evicts LRU down to 200.
		await cache.put("k3", {
			data: sampleData("c"),
			fetchedAt: 300,
			bytes: 100,
		});

		expect(await cache.get("k2")).toBeNull();
		expect(await cache.get("k1")).not.toBeNull();
		expect(await cache.get("k3")).not.toBeNull();
		expect(await cache.estimateTotalBytes()).toBe(200);

		await cache.clear();
		expect(await cache.allKeys()).toEqual([]);
		expect(await cache.estimateTotalBytes()).toBe(0);

		cache.close();
		expect(fake.getCloseCount()).toBe(1);
	});

	it("recovers from QuotaExceededError by evicting LRU entries and retrying", async () => {
		const fake = createFakeIndexedDb({quotaBytes: 250});
		const fallbacks: string[] = [];
		const evicted: Array<{key: string; reason: string}> = [];
		let tick = 1_000;

		const cache = createIndexedDbFeatureSourceCache({
			indexedDB: fake.factory,
			maxBytes: 10_000,
			now: () => (tick += 10),
			onFallback(reason) {
				fallbacks.push(reason);
			},
			onEvict(key, _bytes, reason) {
				evicted.push({key, reason});
			},
		});

		await cache.put("old-1", {
			data: sampleData("old-1"),
			fetchedAt: 1,
			bytes: 100,
		});
		await cache.put("old-2", {
			data: sampleData("old-2"),
			fetchedAt: 2,
			bytes: 100,
		});

		// Adding 100 B exceeds quotaBytes (250) -> triggers quota eviction + retry!
		await cache.put("fresh", {
			data: sampleData("fresh"),
			fetchedAt: 3,
			bytes: 100,
		});

		expect(fallbacks).toContain("quota");
		expect(evicted.some((e) => e.reason === "quota")).toBe(true);
		expect(await cache.get("fresh")).not.toBeNull();
		expect(await cache.get("old-1")).toBeNull();
		cache.close();
	});

	it("degrades gracefully without throwing when quota is permanently exhausted", async () => {
		const fake = createFakeIndexedDb({failQuotaAlways: true});
		const errors: string[] = [];
		const cache = createIndexedDbFeatureSourceCache({
			indexedDB: fake.factory,
			onError(_err, ctx) {
				errors.push(`${ctx.operation}:${ctx.reason}`);
			},
		});

		await expect(
			cache.put("k1", {
				data: sampleData("a"),
				fetchedAt: 1,
				bytes: 100,
			}),
		).resolves.toBeUndefined();
		expect(await cache.get("k1")).toBeNull();
		expect(errors).toContain("put:quota");
		cache.close();
	});

	it("latches private-browsing SecurityError and blocked open errors without crashing", async () => {
		const fakePrivate = createFakeIndexedDb({
			failOpenWith: "SecurityError",
		});
		const reasons: string[] = [];
		const privateCache = createIndexedDbFeatureSourceCache({
			indexedDB: fakePrivate.factory,
			onFallback(reason) {
				reasons.push(reason);
			},
		});

		expect(await privateCache.get("k1")).toBeNull();
		await expect(
			privateCache.put("k1", {
				data: sampleData("a"),
				fetchedAt: 1,
				bytes: 100,
			}),
		).resolves.toBeUndefined();
		expect(privateCache.isAvailable()).toBe(false);
		expect(privateCache.getStatus().degradedReason).toBe(
			"private-browsing",
		);
		expect(reasons).toEqual(["private-browsing"]);

		const fakeBlocked = createFakeIndexedDb({failOpenWith: "blocked"});
		const blockedCache = createIndexedDbFeatureSourceCache({
			indexedDB: fakeBlocked.factory,
		});
		expect(await blockedCache.get("k1")).toBeNull();
		expect(blockedCache.isAvailable()).toBe(false);
		expect(blockedCache.getStatus().degradedReason).toBe("error");
	});

	it("self-heals corrupted records by deleting them and returning null", async () => {
		const fake = createFakeIndexedDb();
		const fallbacks: Array<{reason: string; key?: string}> = [];
		const evictions: Array<{key: string; reason: string}> = [];
		const cache = createIndexedDbFeatureSourceCache({
			indexedDB: fake.factory,
			onFallback(reason, _op, _err, key) {
				fallbacks.push({reason, key});
			},
			onEvict(key, _bytes, reason) {
				evictions.push({key, reason});
			},
		});

		// Initialize store first.
		await cache.put("valid", {
			data: sampleData("ok"),
			fetchedAt: 100,
			bytes: 100,
		});

		// Inject corrupted records directly into the backing store.
		fake.setRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, "bad-schema", {
			schemaVersion: 999,
			key: "bad-schema",
			data: sampleData("x"),
			fetchedAt: 1,
			bytes: 10,
			lastAccessedAt: 1,
		});
		fake.setRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, "bad-features", {
			schemaVersion: 1,
			key: "bad-features",
			data: {type: "FeatureCollection", features: "not-an-array"},
			fetchedAt: 1,
			bytes: 10,
			lastAccessedAt: 1,
		});
		fake.setRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, "bad-nan", {
			schemaVersion: 1,
			key: "bad-nan",
			data: sampleData("x"),
			fetchedAt: Number.NaN,
			bytes: 10,
			lastAccessedAt: 1,
		});

		expect(await cache.get("bad-schema")).toBeNull();
		expect(await cache.get("bad-features")).toBeNull();
		expect(await cache.get("bad-nan")).toBeNull();

		// Corrupted records must be deleted so subsequent reads stay clean.
		expect(
			fake.getRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, "bad-schema"),
		).toBeUndefined();
		expect(
			fake.getRaw(
				DEFAULT_IDB_NAME,
				DEFAULT_IDB_STORE_NAME,
				"bad-features",
			),
		).toBeUndefined();
		expect(
			fake.getRaw(DEFAULT_IDB_NAME, DEFAULT_IDB_STORE_NAME, "bad-nan"),
		).toBeUndefined();

		expect(fallbacks.filter((f) => f.reason === "corrupt")).toHaveLength(3);
		expect(evictions.filter((e) => e.reason === "corrupt")).toHaveLength(3);
		// Valid entry remains untouched.
		expect((await cache.get("valid"))?.data).toEqual(sampleData("ok"));
		cache.close();
	});

	it("handles SSR / non-browser environments where typeof indexedDB === undefined", async () => {
		vi.stubGlobal("indexedDB", undefined);
		const fallbacks: string[] = [];
		const cache = createIndexedDbFeatureSourceCache({
			onFallback(reason) {
				fallbacks.push(reason);
			},
		});

		expect(cache.isAvailable()).toBe(false);
		expect(await cache.get("doc::/a.geojson")).toBeNull();
		await expect(
			cache.put("doc::/a.geojson", {
				data: sampleData("ssr"),
				fetchedAt: 1,
				bytes: 50,
			}),
		).resolves.toBeUndefined();
		expect(await cache.estimateTotalBytes()).toBe(0);
		expect(await cache.evictLRU(0)).toEqual([]);
		expect(await cache.allKeys()).toEqual([]);
		expect(fallbacks).toEqual(["unavailable"]);
	});
});
