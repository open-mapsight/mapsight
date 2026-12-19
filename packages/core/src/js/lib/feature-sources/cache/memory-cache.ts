import {estimateFeatureSourceBytes} from "@/lib/feature-sources/cache/estimate-bytes";
import {
	type EvictionBudgetOptions,
	type EvictionPlan,
	createGdsfEvictionPlanner,
	normalizeEvictionBytes,
} from "@/lib/feature-sources/cache/eviction";
import type {
	FeatureSourceCache,
	FeatureSourceCacheEntry,
} from "@/lib/feature-sources/cache/types";

export type MemoryCacheEvictionOptions = EvictionBudgetOptions;

export type MemoryFeatureSourceCache = FeatureSourceCache & {
	clear(): void;
	keys(): string[];
};

/**
 * Memory cache returned by {@link createMemoryFeatureSourceCache}, extended with
 * opt-in budget eviction. {@link MemoryFeatureSourceCache} stays unchanged so
 * existing implementations and mocks keep type-checking.
 */
export type BudgetAwareMemoryFeatureSourceCache = MemoryFeatureSourceCache & {
	/**
	 * Opt-in budget-driven eviction (GDSF by default, or LRU) with hysteresis
	 * and strict protection-set enforcement. Never runs automatically on `put()`.
	 */
	evictWithBudget(options: MemoryCacheEvictionOptions): Promise<EvictionPlan>;
};

/**
 * Only finite, positive caller-supplied sizes are trusted; anything else
 * (`0`, negative, `NaN`, `±Infinity`) is re-estimated from `data`. The result
 * goes through {@link normalizeEvictionBytes}, so the stored size, the
 * planner's size, and `estimateTotalBytes()` always agree.
 */
function normalizeStoredBytes(
	bytes: number,
	data: FeatureSourceCacheEntry["data"],
): number {
	if (Number.isFinite(bytes) && bytes > 0) {
		return normalizeEvictionBytes(bytes);
	}
	return normalizeEvictionBytes(estimateFeatureSourceBytes(data));
}

type StoredEntry = FeatureSourceCacheEntry & {lastAccessedAt: number};

/**
 * Process-memory adapter (`tier: "memory"`).
 *
 * Safe as a sidecar singleton: concurrent `render()` calls share one Map.
 * `evictLRU` and `evictWithBudget` are opt-in helpers for browser budgets; the
 * SSR sidecar warm set should not call them.
 */
export function createMemoryFeatureSourceCache(): BudgetAwareMemoryFeatureSourceCache {
	const entries = new Map<string, StoredEntry>();
	const planner = createGdsfEvictionPlanner();
	let accessSeq = 0;

	function touch(entry: StoredEntry): StoredEntry {
		entry.lastAccessedAt = ++accessSeq;
		planner.recordAccess(entry.key);
		return entry;
	}

	return {
		get(key) {
			const entry = entries.get(key);
			return Promise.resolve(entry ? {...touch(entry)} : null);
		},

		put(key, entry) {
			const bytes = normalizeStoredBytes(entry.bytes, entry.data);
			entries.set(key, {
				...entry,
				key,
				bytes,
				tier: "memory",
				lastAccessedAt: ++accessSeq,
			});
			planner.recordPut(key, bytes);
			return Promise.resolve();
		},

		delete(key) {
			entries.delete(key);
			planner.remove(key);
			return Promise.resolve();
		},

		estimateTotalBytes() {
			let total = 0n;
			for (const entry of entries.values()) {
				total += BigInt(entry.bytes);
			}
			return Promise.resolve(Number(total));
		},

		evictLRU(targetBytes) {
			const evicted: string[] = [];
			if (targetBytes === Infinity) {
				return Promise.resolve(evicted);
			}
			const targetBig =
				Number.isFinite(targetBytes) && targetBytes > 0
					? BigInt(Math.floor(targetBytes))
					: 0n;
			let total = 0n;
			for (const entry of entries.values()) {
				total += BigInt(entry.bytes);
			}
			if (total <= targetBig) {
				return Promise.resolve(evicted);
			}

			const ordered = [...entries.values()].sort(
				(a, b) => a.lastAccessedAt - b.lastAccessedAt,
			);
			for (const entry of ordered) {
				if (total <= targetBig) {
					break;
				}
				entries.delete(entry.key);
				planner.remove(entry.key);
				total -= BigInt(entry.bytes);
				evicted.push(entry.key);
			}
			return Promise.resolve(evicted);
		},

		evictWithBudget(options) {
			const plan = planner.evict(options);
			for (const key of plan.evictedKeys) {
				entries.delete(key);
			}
			return Promise.resolve(plan);
		},

		clear() {
			entries.clear();
			planner.clear();
		},

		keys() {
			return [...entries.keys()];
		},
	};
}
