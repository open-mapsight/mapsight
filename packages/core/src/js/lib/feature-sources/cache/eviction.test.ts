import {describe, expect, it} from "vitest";

import {buildDocumentCacheKey} from "@/lib/feature-sources/cache/build-cache-key";
import {createMemoryFeatureSourceCache} from "@/lib/feature-sources/cache/memory-cache";
import {collectProtectedSourcesFromState} from "@/lib/feature-sources/cache/protection-graph";
import type {FeatureSourceData} from "@/lib/feature-sources/types";
import type {State} from "@/types";

import {
	DEFAULT_EVICTION_HYSTERESIS,
	MAX_EVICTION_ENTRY_BYTES,
	MAX_GDSF_SCORE,
	MIN_EVICTION_SIZE_MB,
	computeGdsfScore,
	createGdsfEvictionPlanner,
	normalizeEvictionBytes,
	planGdsfEviction,
} from "./eviction";

const MIB = 1024 * 1024;

const sampleCollection: FeatureSourceData = {
	type: "FeatureCollection",
	features: [
		{
			id: "a",
			type: "Feature",
			properties: {name: "alpha"},
			geometry: {type: "Point", coordinates: [10, 52]},
		},
	],
};

function mulberry32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("computeGdsfScore", () => {
	it("computes H = L + (frequency * reloadCost) / sizeMB", () => {
		expect(
			computeGdsfScore({
				inflationFactor: 2.5,
				frequency: 4,
				reloadCost: 1.5,
				sizeBytes: 2 * MIB,
			}),
		).toBeCloseTo(2.5 + (4 * 1.5) / 2, 10);
	});

	it("clamps zero or negative sizes to MIN_EVICTION_SIZE_MB without NaN or Infinity", () => {
		const score = computeGdsfScore({
			inflationFactor: 0,
			frequency: 1,
			sizeBytes: 0,
			reloadCost: 1,
		});
		expect(Number.isFinite(score)).toBe(true);
		expect(score).toBeCloseTo(1 / MIN_EVICTION_SIZE_MB, 5);
	});
});

describe("planGdsfEviction and createGdsfEvictionPlanner", () => {
	it("evicts large low-frequency entries before small high-frequency entries", () => {
		const planner = createGdsfEvictionPlanner();
		// Large once-used entry: H = 1 / 4 = 0.25
		planner.recordPut("huge-cold", 4 * MIB);
		// Medium twice-used entry: H = 2 / 2 = 1.0
		planner.recordPut("medium", 2 * MIB);
		planner.recordAccess("medium");
		// Small hot entry: H = 3 / 1 = 3.0
		planner.recordPut("small-hot", 1 * MIB);
		planner.recordAccess("small-hot");
		planner.recordAccess("small-hot");
		// Total = 7 MiB, cap = 6 MiB, target = floor(6 * 0.8) = 4.8 MiB
		const plan = planner.evict({capBytes: 6 * MIB});

		expect(plan.triggered).toBe(true);
		expect(plan.transientPeakBytes).toBe(7 * MIB);
		expect(plan.targetBytes).toBe(Math.floor(6 * MIB * 0.8));
		expect(plan.evictedKeys).toEqual(["huge-cold"]);
		expect(plan.settledBytes).toBe(3 * MIB);
		expect(plan.overflowed).toBe(false);
		expect(plan.nextInflationFactor).toBeCloseTo(0.25, 10);
		expect(planner.getInflationFactor()).toBeCloseTo(0.25, 10);
	});

	it("advances inflation factor L so stale high-frequency items age out", () => {
		const planner = createGdsfEvictionPlanner();

		// Stale entry hit 3 times while L = 0 -> H = 3 / 1 = 3.0
		planner.recordPut("stale-hot", 1 * MIB);
		planner.recordAccess("stale-hot");
		planner.recordAccess("stale-hot");

		// Evict several filler entries with scores below 3.0, and one with score 4.0
		// First cycle: add a 0.25 MiB filler (H = 4.0) and a 1 MiB filler (H = 1.0)
		// Wait: let's advance L past 3.0 cleanly by evicting entries while "stale-hot" is protected.
		planner.recordPut("expensive-filler", 0.25 * MIB); // H = 1 / 0.25 = 4.0
		const firstPlan = planner.evict({
			capBytes: 1 * MIB,
			hysteresis: 0.8,
			protectedKeys: ["stale-hot"],
		});
		expect(firstPlan.evictedKeys).toEqual(["expensive-filler"]);
		expect(planner.getInflationFactor()).toBeCloseTo(4.0, 10);

		// Now a freshly inserted 1 MiB entry gets H = 4.0 + 1 / 1 = 5.0 > 3.0!
		planner.recordPut("fresh-once", 1 * MIB);
		expect(planner.getEntry("fresh-once")?.score).toBeCloseTo(5.0, 10);
		expect(planner.getEntry("stale-hot")?.score).toBeCloseTo(3.0, 10);

		// Unprotect stale-hot; it now ages out BEFORE fresh-once despite higher frequency!
		const secondPlan = planner.evict({
			capBytes: 1.5 * MIB,
			hysteresis: 0.8,
		});
		expect(secondPlan.evictedKeys).toEqual(["stale-hot"]);
		expect(planner.getEntry("fresh-once")).toBeDefined();
		expect(planner.getEntry("stale-hot")).toBeUndefined();
	});

	it("breaks equal GDSF score ties deterministically by oldest access sequence", () => {
		const planner = createGdsfEvictionPlanner();
		planner.recordPut("first", 2 * MIB);
		planner.recordPut("second", 2 * MIB);
		planner.recordPut("third", 2 * MIB);

		const plan = planner.evict({capBytes: 5 * MIB, hysteresis: 0.8});
		expect(plan.evictedKeys).toEqual(["first"]);
	});

	it("triggers strictly above capBytes and uses 80% hysteresis to avoid cap-boundary thrashing", () => {
		const planner = createGdsfEvictionPlanner();
		planner.recordPut("a", 5 * MIB);
		planner.recordPut("b", 5 * MIB);

		// Exactly at cap (10 MiB): must NOT trigger
		const atCap = planner.evict({capBytes: 10 * MIB});
		expect(atCap.triggered).toBe(false);
		expect(atCap.evictedKeys).toEqual([]);
		expect(atCap.transientPeakBytes).toBe(10 * MIB);
		expect(atCap.settledBytes).toBe(10 * MIB);
		expect(atCap.targetBytes).toBe(
			Math.floor(10 * MIB * DEFAULT_EVICTION_HYSTERESIS),
		);

		// Push slightly over cap (11 MiB > 10 MiB): evicts down to <= 8 MiB
		planner.recordPut("c", 1 * MIB);
		const overCap = planner.evict({capBytes: 10 * MIB});
		expect(overCap.triggered).toBe(true);
		expect(overCap.evictedKeys).toEqual(["a"]);
		expect(overCap.settledBytes).toBe(6 * MIB);

		// Adding another 1 MiB stays well below cap (7 MiB <= 10 MiB): no back-to-back trigger
		planner.recordPut("d", 1 * MIB);
		const afterSmallAdd = planner.evict({capBytes: 10 * MIB});
		expect(afterSmallAdd.triggered).toBe(false);
		expect(afterSmallAdd.evictedKeys).toEqual([]);
	});

	it("honors reloadCostByKey overrides while preserving per-entry inflation aging", () => {
		const planner = createGdsfEvictionPlanner();
		planner.recordPut("cheap", 2 * MIB);
		planner.recordPut("expensive", 2 * MIB);

		const plan = planner.planEviction({
			capBytes: 3 * MIB,
			reloadCostByKey: {cheap: 1, expensive: 10},
		});
		expect(plan.triggered).toBe(true);
		expect(plan.evictedKeys).toEqual(["cheap"]);
		// planEviction is dry-run and does not mutate planner state
		expect(planner.getEntry("cheap")).toBeDefined();
	});

	it("enforces strict overflow safety when protected entries alone exceed capBytes", () => {
		const planner = createGdsfEvictionPlanner();
		planner.recordPut("prot-1", 6 * MIB);
		planner.recordPut("prot-2", 6 * MIB);
		planner.recordPut("unprot-1", 2 * MIB);
		planner.recordPut("unprot-2", 1 * MIB);

		const plan = planner.evict({
			capBytes: 10 * MIB,
			protectedKeys: ["prot-1", "prot-2"],
		});

		expect(plan.triggered).toBe(true);
		expect(plan.overflowed).toBe(true);
		expect(plan.protectedBytes).toBe(12 * MIB);
		expect(plan.settledBytes).toBe(12 * MIB);
		expect(new Set(plan.evictedKeys)).toEqual(
			new Set(["unprot-1", "unprot-2"]),
		);
		expect(plan.evictedKeys).not.toContain("prot-1");
		expect(plan.evictedKeys).not.toContain("prot-2");
	});

	it("never evicts protected entries across 250 deterministic randomized states including forced overflows", () => {
		const rand = mulberry32(0x51a7c0de);

		for (let iter = 0; iter < 250; iter += 1) {
			const entryCount = 5 + Math.floor(rand() * 25);
			const entries = [];
			const protectedKeys = new Set<string>();
			let totalBytes = 0;

			for (let i = 0; i < entryCount; i += 1) {
				const key = `doc-${i}`;
				// Include occasional 0-byte entries alongside varied realistic sizes
				const bytes =
					rand() < 0.08 ? 0 : Math.floor((10 + rand() * 3000) * 1024);
				const frequency = 1 + Math.floor(rand() * 12);
				const reloadCost = 0.5 + rand() * 5;
				const lastAccessedSeq = Math.floor(rand() * 1000);
				entries.push({
					key,
					bytes,
					frequency,
					reloadCost,
					lastAccessedSeq,
				});
				totalBytes += bytes;

				if (rand() < 0.35) {
					protectedKeys.add(key);
				}
			}

			// Force overflow in ~40% of iterations by setting cap below protectedBytes
			const forcedOverflow = iter % 5 < 2;
			const capBytes = forcedOverflow
				? Math.floor(totalBytes * (0.05 + rand() * 0.35))
				: Math.floor(totalBytes * (0.3 + rand() * 0.9));
			const hysteresis = 0.5 + rand() * 0.45;
			const policy =
				iter % 2 === 0 ? ("gdsf" as const) : ("lru" as const);
			const inflationFactor = rand() * 10;

			const plan = planGdsfEviction(entries, {
				capBytes,
				hysteresis,
				protectedKeys,
				policy,
				inflationFactor,
			});
			const repeatPlan = planGdsfEviction(entries, {
				capBytes,
				hysteresis,
				protectedKeys,
				policy,
				inflationFactor,
			});

			// 100% deterministic
			expect(plan).toEqual(repeatPlan);

			// ZERO protected entries may ever be evicted
			for (const evictedKey of plan.evictedKeys) {
				expect(protectedKeys.has(evictedKey)).toBe(false);
			}

			expect(plan.transientPeakBytes).toBe(totalBytes);
			expect(plan.overflowed).toBe(plan.protectedBytes > capBytes);
			expect(plan.triggered).toBe(totalBytes > capBytes);
			expect(Number.isFinite(plan.nextInflationFactor)).toBe(true);
			expect(plan.nextInflationFactor).toBeGreaterThanOrEqual(
				inflationFactor,
			);

			if (plan.triggered) {
				if (plan.protectedBytes <= plan.targetBytes) {
					expect(plan.settledBytes).toBeLessThanOrEqual(
						plan.targetBytes,
					);
				} else {
					expect(plan.settledBytes).toBe(plan.protectedBytes);
				}
			} else {
				expect(plan.evictedKeys).toEqual([]);
				expect(plan.settledBytes).toBe(totalBytes);
			}
		}
	});
});

describe("MemoryFeatureSourceCache opt-in GDSF + protected eviction", () => {
	it("never auto-evicts on put() (preserving SSR warm-set guarantee)", async () => {
		const cache = createMemoryFeatureSourceCache();
		for (let i = 0; i < 20; i += 1) {
			await cache.put(`k-${i}`, {
				data: sampleCollection,
				fetchedAt: i,
				bytes: 2 * MIB,
			});
		}
		expect(cache.keys()).toHaveLength(20);
		expect(await cache.estimateTotalBytes()).toBe(40 * MIB);
	});

	it("evicts with GDSF by default and respects protection-graph cache keys", async () => {
		const cache = createMemoryFeatureSourceCache();
		const sharedUrl = "https://example.test/shared-pois.geojson";
		const largeUrl = "https://example.test/large-lines.geojson";
		const smallUrl = "https://example.test/small-hot.geojson";

		const sharedKey = buildDocumentCacheKey({
			url: sharedUrl,
			revision: "1",
		});
		const largeKey = buildDocumentCacheKey({url: largeUrl, revision: "1"});
		const smallKey = buildDocumentCacheKey({url: smallUrl, revision: "1"});

		await cache.put(sharedKey, {
			data: sampleCollection,
			fetchedAt: 1,
			bytes: 6 * MIB,
		});
		await cache.put(largeKey, {
			data: sampleCollection,
			fetchedAt: 2,
			bytes: 4 * MIB,
		});
		await cache.put(smallKey, {
			data: sampleCollection,
			fetchedAt: 3,
			bytes: 1 * MIB,
		});
		// Boost smallKey frequency via cache hits
		await cache.get(smallKey);
		await cache.get(smallKey);

		const state: State = {
			featureSources: {
				poisVisible: {
					type: "xhr-json",
					url: sharedUrl,
					data: null,
					lastUpdate: 1,
					lastActionType: "DATA_LOADED",
				},
				poisAlias: {
					type: "xhr-json",
					url: sharedUrl,
					data: null,
					lastUpdate: 1,
					lastActionType: "DATA_LOADED",
				},
				linesIdle: {
					type: "xhr-json",
					url: largeUrl,
					data: null,
					lastUpdate: 2,
					lastActionType: "DATA_LOADED",
				},
				smallIdle: {
					type: "xhr-json",
					url: smallUrl,
					data: null,
					lastUpdate: 3,
					lastActionType: "DATA_LOADED",
				},
			},
			map: {
				layers: {
					poisLayer: {
						type: "VectorLayer",
						options: {
							visible: true,
							source: {
								type: "VectorFeatureSource",
								options: {featureSourceId: "poisVisible"},
							},
						},
					},
				},
				size: [800, 600],
			},
		};

		const protection = collectProtectedSourcesFromState(state, {
			featureSourceRevision: "1",
		});

		// Total = 11 MiB > 10 MiB cap; target = 8 MiB.
		// sharedKey (6 MiB) is protected; largeKey (4 MiB, H=0.25) must be evicted
		// while smallKey (1 MiB, H=3.0) stays resident.
		const plan = await cache.evictWithBudget({
			capBytes: 10 * MIB,
			protectedKeys: protection.protectedCacheKeys,
		});

		expect(plan.triggered).toBe(true);
		expect(plan.evictedKeys).toEqual([largeKey]);
		expect(plan.settledBytes).toBe(7 * MIB);
		expect(await cache.get(largeKey)).toBeNull();
		expect(await cache.get(sharedKey)).not.toBeNull();
		expect(await cache.get(smallKey)).not.toBeNull();
		expect(await cache.estimateTotalBytes()).toBe(7 * MIB);
	});

	it("supports opt-in LRU policy via evictWithBudget and stays compatible with evictLRU", async () => {
		const cache = createMemoryFeatureSourceCache();
		await cache.put("oldest", {
			data: sampleCollection,
			fetchedAt: 1,
			bytes: 2 * MIB,
		});
		await cache.put("middle", {
			data: sampleCollection,
			fetchedAt: 2,
			bytes: 4 * MIB,
		});
		await cache.put("newest", {
			data: sampleCollection,
			fetchedAt: 3,
			bytes: 4 * MIB,
		});
		// Access "oldest" multiple times; under LRU it is now newest, so "middle" is LRU
		await cache.get("oldest");

		const plan = await cache.evictWithBudget({
			capBytes: 9 * MIB,
			policy: "lru",
			hysteresis: 0.8,
		});

		expect(plan.triggered).toBe(true);
		expect(plan.evictedKeys).toEqual(["middle"]);
		expect(await cache.get("middle")).toBeNull();
		expect(await cache.get("oldest")).not.toBeNull();
		expect(await cache.get("newest")).not.toBeNull();

		// Legacy evictLRU still works seamlessly afterwards: "oldest" (2 MiB)
		// was accessed before "newest" (4 MiB), so targeting 4 MiB evicts only "oldest".
		const legacyEvicted = await cache.evictLRU(4 * MIB);
		expect(legacyEvicted).toEqual(["oldest"]);
		expect(await cache.estimateTotalBytes()).toBe(4 * MIB);
	});
});

describe("eviction input hardening", () => {
	it("treats a bare protectedKeys string as a single key", async () => {
		const plan = planGdsfEviction(
			[
				{key: "doc-key", bytes: 6 * MIB, lastAccessedSeq: 1},
				{key: "d", bytes: 1 * MIB, lastAccessedSeq: 2},
				{key: "o", bytes: 1 * MIB, lastAccessedSeq: 3},
			],
			{capBytes: 4 * MIB, protectedKeys: "doc-key", policy: "lru"},
		);
		expect(plan.evictedKeys).not.toContain("doc-key");
		expect(new Set(plan.evictedKeys)).toEqual(new Set(["d", "o"]));
		expect(plan.protectedBytes).toBe(6 * MIB);
		expect(plan.overflowed).toBe(true);

		const cache = createMemoryFeatureSourceCache();
		await cache.put("doc-key", {
			data: sampleCollection,
			fetchedAt: 1,
			bytes: 6 * MIB,
		});
		await cache.put("k", {
			data: sampleCollection,
			fetchedAt: 2,
			bytes: MIB,
		});
		const cachePlan = await cache.evictWithBudget({
			capBytes: 4 * MIB,
			protectedKeys: "doc-key",
		});
		expect(cachePlan.evictedKeys).toEqual(["k"]);
		expect(cache.keys()).toEqual(["doc-key"]);
	});

	it("normalizes non-finite and negative sizes consistently", () => {
		expect(normalizeEvictionBytes(Number.NaN)).toBe(0);
		expect(normalizeEvictionBytes(-5)).toBe(0);
		expect(normalizeEvictionBytes(-Infinity)).toBe(0);
		expect(normalizeEvictionBytes(Infinity)).toBe(MAX_EVICTION_ENTRY_BYTES);
		expect(normalizeEvictionBytes(Number.MAX_VALUE)).toBe(
			MAX_EVICTION_ENTRY_BYTES,
		);
		expect(normalizeEvictionBytes(1234)).toBe(1234);

		const plan = planGdsfEviction(
			[
				{key: "inf", bytes: Infinity, lastAccessedSeq: 1},
				{key: "nan", bytes: Number.NaN, lastAccessedSeq: 2},
				{key: "neg", bytes: -100, lastAccessedSeq: 3},
				{key: "ok", bytes: MIB, lastAccessedSeq: 4},
			],
			{capBytes: 10 * MIB},
		);
		expect(plan.transientPeakBytes).toBe(MAX_EVICTION_ENTRY_BYTES + MIB);
		expect(plan.triggered).toBe(true);
		expect(plan.evictedKeys).toContain("inf");
		expect(Number.isFinite(plan.settledBytes)).toBe(true);
		expect(plan.settledBytes).toBeLessThanOrEqual(plan.targetBytes);
		expect(Number.isFinite(plan.nextInflationFactor)).toBe(true);
	});

	it.each([
		["Infinity", Infinity],
		["NaN", Number.NaN],
		["negative", -1024],
		["-Infinity", -Infinity],
		["MAX_VALUE", Number.MAX_VALUE],
	])(
		"keeps memory-cache accounting and the planner in agreement for %s bytes",
		async (_label, bytes) => {
			const cache = createMemoryFeatureSourceCache();
			await cache.put("odd", {
				data: sampleCollection,
				fetchedAt: 1,
				bytes,
			});
			await cache.put("normal", {
				data: sampleCollection,
				fetchedAt: 2,
				bytes: 1024,
			});

			const total = await cache.estimateTotalBytes();
			const storedOdd = (await cache.get("odd"))?.bytes ?? -1;
			expect(Number.isFinite(total)).toBe(true);
			expect(Number.isFinite(storedOdd)).toBe(true);
			expect(storedOdd).toBeGreaterThan(0);
			expect(storedOdd).toBeLessThanOrEqual(MAX_EVICTION_ENTRY_BYTES);
			expect(total).toBe(storedOdd + 1024);

			// Dry-run budget at exactly the reported total: never triggers.
			const atCap = await cache.evictWithBudget({capBytes: total});
			expect(atCap.transientPeakBytes).toBe(total);
			expect(atCap.triggered).toBe(false);

			// Cap below the reported total: the planner must see the same bytes
			// and evict down to the hysteresis target.
			const plan = await cache.evictWithBudget({capBytes: total - 1});
			expect(plan.transientPeakBytes).toBe(total);
			expect(plan.triggered).toBe(true);
			expect(plan.evictedKeys.length).toBeGreaterThan(0);
			expect(await cache.estimateTotalBytes()).toBe(plan.settledBytes);
		},
	);

	it("keeps GDSF scores and the inflation factor finite and monotonic for extreme reload costs", () => {
		const extreme = computeGdsfScore({
			inflationFactor: 0,
			frequency: 1,
			sizeBytes: 1,
			reloadCost: Number.MAX_VALUE,
		});
		expect(extreme).toBe(MAX_GDSF_SCORE);
		expect(
			computeGdsfScore({
				inflationFactor: Infinity,
				frequency: 1,
				sizeBytes: 1,
			}),
		).toBe(MAX_GDSF_SCORE);
		expect(
			computeGdsfScore({
				inflationFactor: Number.NaN,
				frequency: 1,
				sizeBytes: MIB,
			}),
		).toBe(1);

		const planner = createGdsfEvictionPlanner();
		planner.recordPut("tiny-expensive", 1, Number.MAX_VALUE);
		planner.recordPut("big", 4 * MIB);
		planner.recordPut("other", 4 * MIB);

		// Evict everything unprotected: L jumps to the saturated score.
		const first = planner.evict({capBytes: 0});
		expect(first.evictedKeys).toContain("tiny-expensive");
		expect(planner.getInflationFactor()).toBe(MAX_GDSF_SCORE);
		expect(Number.isFinite(planner.getInflationFactor())).toBe(true);

		// L never resets or regresses on later evictions.
		planner.recordPut("after", 2 * MIB);
		expect(planner.getEntry("after")?.score).toBe(MAX_GDSF_SCORE);
		const second = planner.evict({capBytes: 0});
		expect(second.evictedKeys).toEqual(["after"]);
		expect(planner.getInflationFactor()).toBe(MAX_GDSF_SCORE);

		// Externally supplied non-finite scores are clamped, never Infinity.
		const plan = planGdsfEviction(
			[
				{key: "inf-score", bytes: MIB, score: Infinity},
				{key: "nan-score", bytes: MIB, score: Number.NaN},
			],
			{capBytes: 0, inflationFactor: 5},
		);
		expect(plan.evictedKeys).toHaveLength(2);
		expect(plan.nextInflationFactor).toBe(MAX_GDSF_SCORE);
	});

	it("normalizes fractional byte sizes to whole bytes without floating-point over-eviction", () => {
		const plan = planGdsfEviction(
			[
				{key: "fractional", bytes: 24004.8, lastAccessedSeq: 1},
				{key: "keep", bytes: 10000, lastAccessedSeq: 2},
			],
			{capBytes: 12500, policy: "lru"},
		);
		expect(plan.triggered).toBe(true);
		expect(plan.targetBytes).toBe(10000);
		expect(plan.evictedKeys).toEqual(["fractional"]);
		expect(plan.settledBytes).toBe(10000);
	});

	it("preserves exact remaining bytes across unsafe aggregate totals above MAX_SAFE_INTEGER", () => {
		const entries = [{key: "protected-tiny", bytes: 1, lastAccessedSeq: 0}];
		for (let i = 0; i < 8192; i += 1) {
			entries.push({
				key: `huge-${i}`,
				bytes: MAX_EVICTION_ENTRY_BYTES,
				lastAccessedSeq: i + 1,
			});
		}

		const plan = planGdsfEviction(entries, {
			capBytes: 100,
			protectedKeys: ["protected-tiny"],
			policy: "lru",
		});
		expect(plan.triggered).toBe(true);
		expect(plan.evictedKeys).toHaveLength(8192);
		expect(plan.protectedBytes).toBe(1);
		expect(plan.settledBytes).toBe(1);
	});

	it("tolerates runtime null protectedKeys without throwing", () => {
		const plan = planGdsfEviction([{key: "a", bytes: 100}], {
			capBytes: 50,
			protectedKeys: null as unknown as string[],
		});
		expect(plan.evictedKeys).toEqual(["a"]);
	});
});
