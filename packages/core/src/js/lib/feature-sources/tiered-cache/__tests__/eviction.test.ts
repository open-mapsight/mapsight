import {describe, expect, it} from "vitest";

import {
	type EvictionCandidate,
	planEvictions,
} from "@/lib/feature-sources/tiered-cache/eviction";

describe("planEvictions", () => {
	it("evicts nothing when within maxBytes and maxEntries", () => {
		const candidates: EvictionCandidate[] = [
			{
				id: "a",
				bytes: 400,
				lastAccessSeq: 1,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
			{
				id: "b",
				bytes: 400,
				lastAccessSeq: 2,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
		];

		const plan = planEvictions(candidates, {maxBytes: 1000, maxEntries: 3});
		expect(plan.evictIds).toEqual([]);
		expect(plan.remainingBytes).toBe(800);
		expect(plan.protectedOverflow).toBe(false);
	});

	it("evicts in deterministic LRU order down to 80% hysteresis target", () => {
		const candidates: EvictionCandidate[] = [
			{
				id: "c",
				bytes: 300,
				lastAccessSeq: 3,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
			{
				id: "a",
				bytes: 300,
				lastAccessSeq: 1,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
			{
				id: "b",
				bytes: 300,
				lastAccessSeq: 2,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
			{
				id: "d",
				bytes: 300,
				lastAccessSeq: 4,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
		];

		// Total = 1200, maxBytes = 1000 -> hysteresis target = 800.
		// Evicting "a" (900 remaining) then "b" (600 remaining <= 800).
		const plan = planEvictions(candidates, {
			maxBytes: 1000,
			hysteresisRatio: 0.8,
			policy: "lru",
		});
		expect(plan.evictIds).toEqual(["a", "b"]);
		expect(plan.remainingBytes).toBe(600);
		expect(plan.protectedOverflow).toBe(false);
	});

	it("breaks LRU ties deterministically by lexicographic id", () => {
		const candidates: EvictionCandidate[] = [
			{
				id: "zeta",
				bytes: 600,
				lastAccessSeq: 1,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
			{
				id: "alpha",
				bytes: 600,
				lastAccessSeq: 1,
				frequency: 1,
				reloadCostMs: 20,
				protected: false,
			},
		];

		const plan = planEvictions(candidates, {
			maxBytes: 1000,
			hysteresisRatio: 1,
			policy: "lru",
		});
		expect(plan.evictIds).toEqual(["alpha"]);
	});

	it("prefers evicting large low-frequency entries under GDSF and advances inflationL", () => {
		const candidates: EvictionCandidate[] = [
			{
				id: "small-hot",
				bytes: 100_000,
				lastAccessSeq: 1,
				frequency: 8,
				reloadCostMs: 50,
				protected: false,
			},
			{
				id: "huge-cold",
				bytes: 2_000_000,
				lastAccessSeq: 5,
				frequency: 1,
				reloadCostMs: 30,
				protected: false,
			},
			{
				id: "medium-warm",
				bytes: 500_000,
				lastAccessSeq: 3,
				frequency: 3,
				reloadCostMs: 40,
				protected: false,
			},
		];

		const plan = planEvictions(candidates, {
			maxBytes: 1_000_000,
			hysteresisRatio: 0.8,
			policy: "gdsf",
		});
		expect(plan.evictIds).toEqual(["huge-cold"]);
		expect(plan.remainingBytes).toBe(600_000);
		expect(plan.nextInflationL).toBeGreaterThan(0);
	});

	it("never evicts protected entries even when protected bytes exceed maxBytes", () => {
		const candidates: EvictionCandidate[] = [
			{
				id: "active-1",
				bytes: 700,
				lastAccessSeq: 1,
				frequency: 1,
				reloadCostMs: 10,
				protected: true,
			},
			{
				id: "active-2",
				bytes: 700,
				lastAccessSeq: 2,
				frequency: 1,
				reloadCostMs: 10,
				protected: true,
			},
			{
				id: "background",
				bytes: 400,
				lastAccessSeq: 3,
				frequency: 1,
				reloadCostMs: 10,
				protected: false,
			},
		];

		const plan = planEvictions(candidates, {
			maxBytes: 1000,
			hysteresisRatio: 0.8,
			policy: "lru",
		});
		expect(plan.evictIds).toEqual(["background"]);
		expect(plan.remainingBytes).toBe(1400);
		expect(plan.protectedBytes).toBe(1400);
		expect(plan.protectedOverflow).toBe(true);
	});
});
