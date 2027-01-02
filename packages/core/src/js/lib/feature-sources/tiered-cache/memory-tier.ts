import type {
	FeatureSourceCache,
	FeatureSourceCacheEntry,
} from "@/lib/feature-sources/cache/types";
import {estimateTieredFeatureSourceBytes} from "@/lib/feature-sources/tiered-cache/estimate-bytes";
import {
	DEFAULT_HYSTERESIS_RATIO,
	planEvictions,
} from "@/lib/feature-sources/tiered-cache/eviction";
import type {
	FeatureSourceBytesEstimator,
	WarmMemoryTierOptions,
} from "@/lib/feature-sources/tiered-cache/types";

export const DEFAULT_WARM_MEMORY_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_RELOAD_COST_MS = 25;

type StoredMemoryEntry = FeatureSourceCacheEntry & {
	lastAccessSeq: number;
	frequency: number;
	reloadCostMs: number;
};

export type BoundedMemoryTierOptions = WarmMemoryTierOptions & {
	estimateBytes?: FeatureSourceBytesEstimator;
	getProtectedKeys?: () => ReadonlySet<string>;
	onEvict?: (
		entry: FeatureSourceCacheEntry,
		reason: "budget" | "oversize",
	) => void | Promise<void>;
};

export type BoundedMemoryTier = FeatureSourceCache & {
	peek(key: string): FeatureSourceCacheEntry | null;
	keys(): string[];
	clear(): void;
	size(): number;
	getTotalBytesSync(): number;
};

/**
 * Bounded off-Redux in-memory warm tier (`tier: "memory"`) with deterministic
 * LRU/GDSF eviction, hysteresis, and spill callback for demotion to IndexedDB.
 */
export function createBoundedMemoryTier(
	options: BoundedMemoryTierOptions = {},
): BoundedMemoryTier {
	const maxBytes =
		options.maxBytes !== undefined && Number.isFinite(options.maxBytes)
			? Math.max(0, options.maxBytes)
			: DEFAULT_WARM_MEMORY_MAX_BYTES;
	const maxEntries =
		options.maxEntries !== undefined && Number.isFinite(options.maxEntries)
			? Math.max(0, Math.floor(options.maxEntries))
			: undefined;
	const policy = options.evictionPolicy ?? "lru";
	const hysteresisRatio = options.hysteresisRatio ?? DEFAULT_HYSTERESIS_RATIO;
	const estimator = options.estimateBytes ?? estimateTieredFeatureSourceBytes;

	const entries = new Map<string, StoredMemoryEntry>();
	let accessSeq = 0;
	let totalBytes = 0;
	let inflationL = 0;

	function toPublicEntry(stored: StoredMemoryEntry): FeatureSourceCacheEntry {
		return {
			key: stored.key,
			data: stored.data,
			ids: stored.ids,
			featuresById: stored.featuresById,
			fetchedAt: stored.fetchedAt,
			ageSec: stored.ageSec,
			etag: stored.etag,
			lastModified: stored.lastModified,
			cacheControl: stored.cacheControl,
			expires: stored.expires,
			date: stored.date,
			bytes: stored.bytes,
			tier: "memory",
		};
	}

	async function evictIfNeeded(protectedKey?: string): Promise<string[]> {
		const externalProtected = options.getProtectedKeys?.();
		const candidates = [...entries.values()].map((entry) => ({
			id: entry.key,
			bytes: entry.bytes,
			lastAccessSeq: entry.lastAccessSeq,
			frequency: entry.frequency,
			reloadCostMs: entry.reloadCostMs,
			protected:
				entry.key === protectedKey ||
				(externalProtected?.has(entry.key) ?? false),
		}));

		const plan = planEvictions(candidates, {
			maxBytes,
			maxEntries,
			hysteresisRatio,
			policy,
			inflationL,
		});
		inflationL = plan.nextInflationL;

		for (const victimKey of plan.evictIds) {
			const victim = entries.get(victimKey);
			if (!victim) {
				continue;
			}
			entries.delete(victimKey);
			totalBytes = Math.max(0, totalBytes - victim.bytes);
			await options.onEvict?.(toPublicEntry(victim), "budget");
		}
		return plan.evictIds;
	}

	return {
		get(key) {
			const entry = entries.get(key);
			if (!entry) {
				return Promise.resolve(null);
			}
			entry.lastAccessSeq = ++accessSeq;
			entry.frequency += 1;
			return Promise.resolve(toPublicEntry(entry));
		},

		peek(key) {
			const entry = entries.get(key);
			return entry ? toPublicEntry(entry) : null;
		},

		async put(key, entry) {
			const bytes = entry.bytes > 0 ? entry.bytes : estimator(entry.data);
			const existing = entries.get(key);

			// A single entry larger than the entire warm-memory budget spills
			// straight down instead of wiping all smaller warm entries.
			if (maxBytes === 0 || bytes > maxBytes || maxEntries === 0) {
				if (existing) {
					entries.delete(key);
					totalBytes = Math.max(0, totalBytes - existing.bytes);
				}
				await options.onEvict?.(
					{
						...entry,
						key,
						bytes,
						tier: "memory",
					},
					"oversize",
				);
				return;
			}

			if (existing) {
				totalBytes = Math.max(0, totalBytes - existing.bytes);
			}
			const stored: StoredMemoryEntry = {
				...entry,
				key,
				bytes,
				tier: "memory",
				lastAccessSeq: ++accessSeq,
				frequency: (existing?.frequency ?? 0) + 1,
				reloadCostMs: existing?.reloadCostMs ?? DEFAULT_RELOAD_COST_MS,
			};
			entries.set(key, stored);
			totalBytes += bytes;

			await evictIfNeeded(key);
		},

		delete(key) {
			const existing = entries.get(key);
			if (existing) {
				entries.delete(key);
				totalBytes = Math.max(0, totalBytes - existing.bytes);
			}
			return Promise.resolve();
		},

		estimateTotalBytes() {
			return Promise.resolve(totalBytes);
		},

		async evictLRU(targetBytes) {
			const safeTarget = Math.max(0, targetBytes);
			if (totalBytes <= safeTarget) {
				return [];
			}
			const externalProtected = options.getProtectedKeys?.();
			const candidates = [...entries.values()].map((entry) => ({
				id: entry.key,
				bytes: entry.bytes,
				lastAccessSeq: entry.lastAccessSeq,
				frequency: entry.frequency,
				reloadCostMs: entry.reloadCostMs,
				protected: externalProtected?.has(entry.key) ?? false,
			}));
			const plan = planEvictions(candidates, {
				maxBytes: safeTarget,
				hysteresisRatio: 1,
				policy: "lru",
			});
			for (const victimKey of plan.evictIds) {
				const victim = entries.get(victimKey);
				if (!victim) {
					continue;
				}
				entries.delete(victimKey);
				totalBytes = Math.max(0, totalBytes - victim.bytes);
				await options.onEvict?.(toPublicEntry(victim), "budget");
			}
			return plan.evictIds;
		},

		keys() {
			return [...entries.keys()];
		},

		clear() {
			entries.clear();
			totalBytes = 0;
			inflationL = 0;
		},

		size() {
			return entries.size;
		},

		getTotalBytesSync() {
			return totalBytes;
		},
	};
}
