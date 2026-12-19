import {describe, expect, expectTypeOf, it} from "vitest";

import {
	type BudgetAwareMemoryFeatureSourceCache,
	type MemoryFeatureSourceCache,
	createMemoryFeatureSourceCache,
} from "./memory-cache";

const collection = {
	type: "FeatureCollection" as const,
	features: [
		{
			id: "a",
			type: "Feature" as const,
			properties: {},
			geometry: {type: "Point" as const, coordinates: [1, 2]},
		},
	],
};

describe("createMemoryFeatureSourceCache", () => {
	it("round-trips a parsed FeatureCollection", async () => {
		const cache = createMemoryFeatureSourceCache();
		await cache.put("doc::/a.geojson", {
			data: collection,
			fetchedAt: 100,
			bytes: 0,
		});

		const entry = await cache.get("doc::/a.geojson");
		expect(entry?.tier).toBe("memory");
		expect(entry?.data).toEqual(collection);
		expect(entry?.bytes).toBeGreaterThan(0);
	});

	it("evicts least-recently used entries down to a byte target", async () => {
		const cache = createMemoryFeatureSourceCache();
		await cache.put("old", {
			data: collection,
			fetchedAt: 1,
			bytes: 100,
		});
		await cache.put("new", {
			data: collection,
			fetchedAt: 2,
			bytes: 100,
		});
		await cache.get("new");

		const evicted = await cache.evictLRU(100);
		expect(evicted).toEqual(["old"]);
		expect(await cache.get("old")).toBeNull();
		expect(await cache.get("new")).not.toBeNull();
	});

	it("evicts by access order when timestamps would tie", async () => {
		const cache = createMemoryFeatureSourceCache();
		await cache.put("first", {
			data: collection,
			fetchedAt: 1,
			bytes: 100,
		});
		await cache.put("second", {
			data: collection,
			fetchedAt: 1,
			bytes: 100,
		});
		await cache.get("first");

		const evicted = await cache.evictLRU(100);
		expect(evicted).toEqual(["second"]);
	});

	it("keeps MemoryFeatureSourceCache compatible with implementations lacking evictWithBudget", () => {
		// Type-level guard: an existing implementation/mock without
		// `evictWithBudget` must still satisfy the public interface.
		const legacy = {
			get: () => Promise.resolve(null),
			put: () => Promise.resolve(),
			delete: () => Promise.resolve(),
			estimateTotalBytes: () => Promise.resolve(0),
			evictLRU: () => Promise.resolve([]),
			clear: () => undefined,
			keys: () => [],
		} satisfies MemoryFeatureSourceCache;
		const asPublic: MemoryFeatureSourceCache = legacy;
		expectTypeOf(legacy).toExtend<MemoryFeatureSourceCache>();
		expectTypeOf<MemoryFeatureSourceCache>().not.toHaveProperty(
			"evictWithBudget",
		);
		expect(asPublic.keys()).toEqual([]);

		const cache = createMemoryFeatureSourceCache();
		expectTypeOf(
			cache,
		).toEqualTypeOf<BudgetAwareMemoryFeatureSourceCache>();
		expectTypeOf(cache).toExtend<MemoryFeatureSourceCache>();
		expectTypeOf(cache.evictWithBudget).toBeFunction();
		expect(typeof cache.evictWithBudget).toBe("function");
	});
});
