import {describe, expect, it, vi} from "vitest";

import matchPath from "./matchPath";

describe("matchPath", () => {
	it("returns named params when the path matches", () => {
		expect(matchPath(["map", "layers", "base"], "map/layers/:id")).toEqual({
			id: "base",
		});
	});

	it("returns an empty object for a static match", () => {
		expect(matchPath(["map", "view"], "map/view")).toEqual({});
	});

	it("returns false when a static segment differs", () => {
		expect(matchPath(["map", "view"], "map/layers")).toBe(false);
	});

	it("returns false when the lengths differ", () => {
		expect(matchPath(["map"], "map/:id")).toBe(false);
		expect(matchPath(["map", "layers", "x"], "map/:id")).toBe(false);
	});

	it.each(["toString", "constructor", "__proto__", "hasOwnProperty"])(
		"handles Object.prototype property name %s safely as a pattern",
		(key) => {
			expect(matchPath([key], key)).toEqual({});
			expect(matchPath(["other"], key)).toBe(false);
		},
	);

	it("evicts the least-recently-used pattern, not the oldest inserted one", () => {
		// Mirrors MAX_PATTERN_CACHE_SIZE in matchPath.ts.
		const capacity = 500;
		const patternAt = (i: number) => `lru/fill-${i}/:id`;
		const matchAt = (i: number, id: string) =>
			matchPath(["lru", `fill-${i}`, id], patternAt(i));

		// Fill the cache with exactly `capacity` fresh patterns. This flushes any
		// entries left by earlier tests, so insertion order is fill-0 .. fill-499.
		for (let i = 0; i < capacity; i += 1) {
			expect(matchAt(i, String(i))).toEqual({id: String(i)});
		}

		// Re-access the oldest inserted pattern while it is still cached, making
		// fill-1 the least-recently-used entry.
		const hot = 0;
		const leastRecentlyUsed = 1;
		const splitSpy = vi.spyOn(String.prototype, "split");
		const hotRefresh = matchAt(hot, "refresh");
		const splitsOnRefresh = splitSpy.mock.calls.length;
		splitSpy.mockRestore();
		expect(hotRefresh).toEqual({id: "refresh"});
		expect(splitsOnRefresh).toBe(0);

		// Overflow capacity by one: LRU evicts fill-1, FIFO would evict fill-0.
		expect(matchAt(capacity, "overflow")).toEqual({id: "overflow"});

		const splitSpyAfter = vi.spyOn(String.prototype, "split");
		const hotResult = matchAt(hot, "a");
		const splitsForHot = splitSpyAfter.mock.calls.length;
		const lruResult = matchAt(leastRecentlyUsed, "b");
		const splitsForLru = splitSpyAfter.mock.calls.length - splitsForHot;
		splitSpyAfter.mockRestore();

		// The refreshed hot pattern survived and is served from cache.
		expect(hotResult).toEqual({id: "a"});
		expect(splitsForHot).toBe(0);
		// The least-recently-used pattern was evicted and is re-parsed on demand.
		expect(lruResult).toEqual({id: "b"});
		expect(splitsForLru).toBe(1);
	});
});
