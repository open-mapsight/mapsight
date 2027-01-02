import {withPath} from "@/lib/base/actions";
import {
	FEATURE_SOURCE_DATA,
	evictFeatureSourceData,
	load as loadFeatureSourceAction,
} from "@/lib/feature-sources/actions";
import {
	buildCacheKey,
	buildDocumentCacheKey,
	documentCacheKeyMatchesUrl,
} from "@/lib/feature-sources/cache/build-cache-key";
import {
	type FreshnessDecision,
	allowsStaleOnError,
	canServeDocumentCacheEntry,
	evaluateFreshness,
	isShareableCachedResponse,
	shouldPersistDocumentCache,
} from "@/lib/feature-sources/cache/http-freshness";
import {
	type CacheWriteGeneration,
	bumpDocumentCacheGeneration,
	captureCacheWriteGeneration,
	createAbortError,
	isAbortError,
	isCacheWriteGenerationCurrent,
	singleFlightIfShareable,
	withDocumentCacheWrite,
} from "@/lib/feature-sources/cache/single-flight";
import type {FeatureSourceCacheEntry} from "@/lib/feature-sources/cache/types";
import {rememberLoadTime} from "@/lib/feature-sources/load-time";
import {
	allowsStaleIfErrorForFailure,
	fetchXhrJson,
	resolveXhrJsonUrl,
} from "@/lib/feature-sources/loaders/xhr-json-loader";
import {
	ERROR_COLD_CACHE,
	hasFeatureSourceLocalEdits,
} from "@/lib/feature-sources/selectors";
import {estimateTieredFeatureSourceBytes} from "@/lib/feature-sources/tiered-cache/estimate-bytes";
import {
	DEFAULT_HYSTERESIS_RATIO,
	planEvictions,
} from "@/lib/feature-sources/tiered-cache/eviction";
import {
	type IndexedDbFeatureSourceCache,
	createIndexedDbFeatureSourceCache,
} from "@/lib/feature-sources/tiered-cache/idb-tier";
import {
	type BoundedMemoryTier,
	createBoundedMemoryTier,
} from "@/lib/feature-sources/tiered-cache/memory-tier";
import {collectProtectedFeatureSources} from "@/lib/feature-sources/tiered-cache/protection";
import type {
	HotEvictionResult,
	HotTierOptions,
	ProtectedFeatureSources,
	TieredCacheEvent,
	TieredCacheMetrics,
	TieredCacheTelemetryListener,
	TieredFeatureSourceCache,
	TieredFeatureSourceCacheOptions,
	TieredInvalidateTarget,
	TieredLoadOptions,
} from "@/lib/feature-sources/tiered-cache/types";
import type {
	FeatureSourceData,
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {EnhancedStore, State} from "@/types";

type HotEntryTracker = {
	lastAccessSeq: number;
	frequency: number;
	reloadCostMs: number;
	bytes: number;
	dataRef: FeatureSourceData | null;
};

type DocumentMeta = {
	fetchedAt: number;
	ageSec?: number;
	etag?: string;
	lastModified?: string;
	cacheControl?: string;
	expires?: string;
	date?: string;
};

const DEFAULT_RELOAD_COST_MS = 30;

function createEmptyMetrics(): TieredCacheMetrics {
	return {
		hits: {hot: 0, memory: 0, idb: 0, total: 0},
		misses: 0,
		revalidations: {
			notModified: 0,
			refreshed: 0,
			staleWhileRevalidate: 0,
			staleIfError: 0,
		},
		demotions: {
			hotToMemory: 0,
			hotToIdb: 0,
			memoryToIdb: 0,
			hotToCold: 0,
			total: 0,
		},
		promotions: {
			memoryToHot: 0,
			idbToMemory: 0,
			idbToHot: 0,
			coldToHot: 0,
			total: 0,
		},
		evictions: {hot: 0, memory: 0, idb: 0, total: 0},
		coalescedFlights: 0,
		abortedRequests: 0,
		idbFallbacks: 0,
		corruptedEntriesDropped: 0,
		estimatedBytes: {hot: 0, hotPeak: 0, memory: 0, idb: 0},
	};
}

function cloneMetrics(metrics: TieredCacheMetrics): TieredCacheMetrics {
	return {
		hits: {...metrics.hits},
		misses: metrics.misses,
		revalidations: {...metrics.revalidations},
		demotions: {...metrics.demotions},
		promotions: {...metrics.promotions},
		evictions: {...metrics.evictions},
		coalescedFlights: metrics.coalescedFlights,
		abortedRequests: metrics.abortedRequests,
		idbFallbacks: metrics.idbFallbacks,
		corruptedEntriesDropped: metrics.corruptedEntriesDropped,
		estimatedBytes: {...metrics.estimatedBytes},
	};
}

function isSharedCachePolicy(shared: boolean | undefined): boolean {
	if (shared !== undefined) {
		return shared;
	}
	return typeof window === "undefined";
}

/**
 * Creates an opt-in multi-tier cache and eviction coordinator for feature
 * sources:
 *
 * - **Hot tier:** Redux working set with calibrated L0 byte budgeting,
 *   deterministic LRU/GDSF eviction, hysteresis, and transitive active-source
 *   protection (`visible`, `selected`, `listed`, `loading`, `edited`, `pinned`,
 *   `combined` members, declared dependencies).
 * - **Warm tiers:** Bounded off-Redux in-memory cache + optional SSR-safe,
 *   quota/corruption-resilient IndexedDB cache.
 * - **Cold tier:** Single-flight HTTP rehydration with per-waiter `AbortSignal`
 *   isolation and `ETag` / `Last-Modified` / TTL revalidation.
 *
 * Also implements `FeatureSourceCache` (`get`/`put`/`delete`/`estimateTotalBytes`/
 * `evictLRU`/`keys`) so it plugs directly into `createMapsightStore`
 * `extraArgument.featureSourceCache` and UI `createOptions.featureSourceCache`.
 */
export function createTieredFeatureSourceCache(
	options: TieredFeatureSourceCacheOptions = {},
): TieredFeatureSourceCache {
	const estimateBytes =
		options.estimateBytes ?? estimateTieredFeatureSourceBytes;
	const hasCustomClock = options.now !== undefined;
	const now = options.now ?? (() => Date.now());
	const coldOptions = options.cold ?? {};
	const fetchDocument = coldOptions.fetchDocument ?? fetchXhrJson;
	const sharedCache = isSharedCachePolicy(coldOptions.shared);
	const revision = coldOptions.revision;
	const ttlPolicy = coldOptions.ttl;

	const memoryEnabled = options.memory?.enabled !== false;
	const idbEnabled = options.idb?.enabled === true;
	const idbWritePolicy = options.idb?.writePolicy ?? "spill";

	const metrics = createEmptyMetrics();
	const listeners = new Set<TieredCacheTelemetryListener>();

	let hotOptions: HotTierOptions | undefined = options.hot
		? {...options.hot}
		: undefined;
	let attachedStore: EnhancedStore | null = null;
	let unsubscribeStore: (() => void) | null = null;

	const hotTrackers = new Map<string, HotEntryTracker>();
	const pinTokensBySource = new Map<string, Set<string>>();
	const demotedSourceIds = new Set<string>();
	const transientProtectedSources = new Set<string>();
	const internalStoreHydrations = new Set<string>();
	const lastWarmServeTierByKey = new Map<string, "memory" | "idb" | "cold">();
	const documentMetaByKey = new Map<string, DocumentMeta>();

	let hotAccessSeq = 0;
	let hotInflationL = 0;
	let pinSeq = 0;
	let hotEnforcementChain: Promise<HotEvictionResult> = Promise.resolve({
		evictedSourceIds: [],
		demotedTo: {},
		remainingBytes: 0,
		protectedOverflow: false,
	});
	let enforcementScheduled = false;

	let idbTier: IndexedDbFeatureSourceCache | null = null;
	let memoryTier: BoundedMemoryTier | null = null;

	function syncWarmByteGauges(): void {
		metrics.estimatedBytes.memory = memoryTier
			? memoryTier.getTotalBytesSync()
			: 0;
		metrics.estimatedBytes.idb = idbTier ? idbTier.getTotalBytesSync() : 0;
	}

	function emit(event: TieredCacheEvent): void {
		syncWarmByteGauges();
		if (options.onEvent) {
			try {
				options.onEvent(event);
			} catch {
				// Telemetry hook errors must never disrupt caching.
			}
		}
		if (options.onMetrics || listeners.size > 0) {
			const snapshot = cloneMetrics(metrics);
			if (options.onMetrics) {
				try {
					options.onMetrics(snapshot, event);
				} catch {
					// Telemetry hook errors must never disrupt caching.
				}
			}
			for (const listener of listeners) {
				try {
					listener(event, snapshot);
				} catch {
					// Listener errors must never disrupt caching.
				}
			}
		}
	}

	if (idbEnabled) {
		idbTier = createIndexedDbFeatureSourceCache({
			...options.idb,
			estimateBytes,
			now,
			onFallback(reason, _operation, error, key) {
				metrics.idbFallbacks += 1;
				if (reason === "corrupt") {
					metrics.corruptedEntriesDropped += 1;
				}
				emit({
					type: "fallback",
					tier: "idb",
					reason,
					key,
					error,
				});
			},
			onEvict(key, bytes, reason) {
				metrics.evictions.idb += 1;
				metrics.evictions.total += 1;
				emit({
					type: "evict",
					tier: "idb",
					key,
					bytes,
					reason,
				});
			},
		});
	}

	if (memoryEnabled) {
		memoryTier = createBoundedMemoryTier({
			...options.memory,
			estimateBytes,
			async onEvict(entry, reason) {
				if (reason === "budget") {
					metrics.evictions.memory += 1;
					metrics.evictions.total += 1;
					emit({
						type: "evict",
						tier: "memory",
						key: entry.key,
						bytes: entry.bytes,
						reason: "budget",
					});
				}
				if (idbTier && idbTier.isAvailable()) {
					await idbTier.put(entry.key, {
						data: entry.data,
						fetchedAt: entry.fetchedAt,
						ageSec: entry.ageSec,
						etag: entry.etag,
						lastModified: entry.lastModified,
						cacheControl: entry.cacheControl,
						expires: entry.expires,
						date: entry.date,
						bytes: entry.bytes,
					});
					metrics.demotions.memoryToIdb += 1;
					metrics.demotions.total += 1;
					emit({
						type: "demote",
						from: "memory",
						to: "idb",
						key: entry.key,
						bytes: entry.bytes,
					});
				}
			},
		});
	}

	function getControllerName(): string {
		return hotOptions?.featureSourcesControllerName ?? "featureSources";
	}

	function getSourcesState(state?: State): FeatureSourcesState {
		const targetState = state ?? attachedStore?.getState();
		if (!targetState) {
			return {};
		}
		return (targetState[getControllerName()] ?? {}) as FeatureSourcesState;
	}

	function cacheKeyForSource(
		sourceId: string,
		source: FeatureSourceState,
	): string {
		return buildCacheKey({
			controllerName: getControllerName(),
			featureSourceId: sourceId,
			url: source.type === "xhr-json" ? source.url : undefined,
			appVersion: revision,
		});
	}

	function recordMeta(
		key: string,
		meta: Partial<DocumentMeta> & {fetchedAt: number},
	): void {
		const existing = documentMetaByKey.get(key);
		documentMetaByKey.set(key, {
			fetchedAt: meta.fetchedAt,
			ageSec: meta.ageSec ?? existing?.ageSec,
			etag: meta.etag ?? existing?.etag,
			lastModified: meta.lastModified ?? existing?.lastModified,
			cacheControl: meta.cacheControl ?? existing?.cacheControl,
			expires: meta.expires ?? existing?.expires,
			date: meta.date ?? existing?.date,
		});
	}

	function getPinnedIdsSet(): Set<string> {
		const ids = new Set<string>();
		for (const [sourceId, tokens] of pinTokensBySource) {
			if (tokens.size > 0) {
				ids.add(sourceId);
			}
		}
		return ids;
	}

	function computeProtected(
		state: State,
		extraPinned?: Iterable<string>,
	): ProtectedFeatureSources {
		const pinned = getPinnedIdsSet();
		for (const id of transientProtectedSources) {
			pinned.add(id);
		}
		if (extraPinned) {
			for (const id of extraPinned) {
				pinned.add(id);
			}
		}
		return collectProtectedFeatureSources(state, {
			featureSourcesControllerName: getControllerName(),
			mapControllerNames: hotOptions?.mapControllerNames,
			selectionControllerNames: hotOptions?.selectionControllerNames,
			listControllerNames: hotOptions?.listControllerNames,
			pinnedSourceIds: pinned,
			dependencies: hotOptions?.dependencies,
			getProtectedSourceIds: hotOptions?.getProtectedSourceIds,
		});
	}

	function refreshHotTrackers(state: State): {
		hotBytes: number;
		newlyLoadedIds: string[];
	} {
		const sources = getSourcesState(state);
		const newlyLoadedIds: string[] = [];
		let hotBytes = 0;

		for (const id of [...hotTrackers.keys()]) {
			if (!Object.hasOwn(sources, id) || !sources[id]) {
				hotTrackers.delete(id);
				demotedSourceIds.delete(id);
			}
		}

		for (const [id, source] of Object.entries(sources)) {
			if (!source) {
				continue;
			}
			const prev = hotTrackers.get(id);
			if (!source.data) {
				if (prev) {
					prev.bytes = 0;
					prev.dataRef = null;
				}
				continue;
			}

			const bytes =
				prev && prev.dataRef === source.data
					? prev.bytes
					: estimateBytes(source.data);
			hotBytes += bytes;

			if (!prev || prev.dataRef !== source.data) {
				const wasEmpty = !prev || prev.dataRef === null;
				hotTrackers.set(id, {
					lastAccessSeq: ++hotAccessSeq,
					frequency: (prev?.frequency ?? 0) + 1,
					reloadCostMs: prev?.reloadCostMs ?? DEFAULT_RELOAD_COST_MS,
					bytes,
					dataRef: source.data,
				});
				newlyLoadedIds.push(id);
				demotedSourceIds.delete(id);

				if (wasEmpty && !internalStoreHydrations.has(id)) {
					const key = cacheKeyForSource(id, source);
					const servedFrom = lastWarmServeTierByKey.get(key);
					if (servedFrom) {
						lastWarmServeTierByKey.delete(key);
						if (servedFrom === "memory") {
							metrics.promotions.memoryToHot += 1;
							metrics.promotions.total += 1;
							emit({
								type: "promote",
								from: "memory",
								to: "hot",
								key,
								sourceId: id,
								bytes,
							});
						} else if (servedFrom === "idb") {
							metrics.promotions.idbToHot += 1;
							metrics.promotions.total += 1;
							emit({
								type: "promote",
								from: "idb",
								to: "hot",
								key,
								sourceId: id,
								bytes,
							});
						} else if (servedFrom === "cold") {
							metrics.promotions.coldToHot += 1;
							metrics.promotions.total += 1;
							emit({
								type: "promote",
								from: "cold",
								to: "hot",
								key,
								sourceId: id,
								bytes,
							});
						}
					}
				}
			}
		}

		metrics.estimatedBytes.hot = hotBytes;
		if (hotBytes > metrics.estimatedBytes.hotPeak) {
			metrics.estimatedBytes.hotPeak = hotBytes;
		}
		return {hotBytes, newlyLoadedIds};
	}

	async function persistWarmEntry(
		key: string,
		entry: Omit<FeatureSourceCacheEntry, "key" | "tier">,
	): Promise<void> {
		const bytes = entry.bytes > 0 ? entry.bytes : estimateBytes(entry.data);
		const normalized = {...entry, bytes};
		recordMeta(key, normalized);

		if (memoryTier) {
			await memoryTier.put(key, normalized);
			if (
				idbTier &&
				idbTier.isAvailable() &&
				idbWritePolicy === "write-through"
			) {
				await idbTier.put(key, normalized);
			}
			syncWarmByteGauges();
			return;
		}

		if (idbTier && idbTier.isAvailable()) {
			await idbTier.put(key, normalized);
			syncWarmByteGauges();
		}
	}

	function canEvictSourceType(source: FeatureSourceState): boolean {
		if (source.type === "xhr-json" && typeof source.url === "string") {
			return true;
		}
		if (source.type === "combined") {
			return false;
		}
		if (
			hotOptions?.evictNonXhrSources === true &&
			(memoryTier !== null || (idbTier !== null && idbTier.isAvailable()))
		) {
			return true;
		}
		return false;
	}

	async function demoteSourceFromHot(
		sourceId: string,
		opts: {
			targetTier?: "memory" | "idb" | "cold";
			force?: boolean;
			reason: "budget" | "invalidate" | "purge" | "clear";
		},
	): Promise<"memory" | "idb" | "cold" | null> {
		if (!attachedStore) {
			return null;
		}
		const controllerName = getControllerName();
		const initialState = attachedStore.getState();
		const initialSource = getSourcesState(initialState)[sourceId];
		if (!initialSource || !initialSource.data) {
			return null;
		}
		if (initialSource.isLoading) {
			return null;
		}
		if (!opts.force) {
			if (hasFeatureSourceLocalEdits(initialSource)) {
				return null;
			}
			const protectedSources = computeProtected(initialState);
			if (protectedSources.has(sourceId)) {
				return null;
			}
		}

		const snapshotData = initialSource.data;
		const key = cacheKeyForSource(sourceId, initialSource);
		const tracker = hotTrackers.get(sourceId);
		const bytes = tracker?.bytes || estimateBytes(snapshotData);
		const existingMeta =
			documentMetaByKey.get(key) ?? memoryTier?.peek(key) ?? undefined;
		const fetchedAt =
			existingMeta?.fetchedAt ?? initialSource.loadedAt ?? now();

		const target: "memory" | "idb" | "cold" =
			opts.targetTier ??
			(memoryTier
				? "memory"
				: idbTier && idbTier.isAvailable()
					? "idb"
					: "cold");

		// Step 1 (write-before-evict): persist to warm tier BEFORE clearing Redux.
		let actualTarget: "memory" | "idb" | "cold" = target;
		const warmPayload: Omit<FeatureSourceCacheEntry, "key" | "tier"> = {
			data: snapshotData,
			fetchedAt,
			ageSec: existingMeta?.ageSec,
			etag: existingMeta?.etag,
			lastModified: existingMeta?.lastModified,
			cacheControl: existingMeta?.cacheControl,
			expires: existingMeta?.expires,
			date: existingMeta?.date,
			bytes,
		};

		if (target === "memory") {
			if (memoryTier) {
				await memoryTier.put(key, warmPayload);
				if (
					idbTier &&
					idbTier.isAvailable() &&
					idbWritePolicy === "write-through"
				) {
					await idbTier.put(key, warmPayload);
				}
				actualTarget = memoryTier.peek(key)
					? "memory"
					: idbTier && idbTier.isAvailable()
						? "idb"
						: "cold";
			} else if (idbTier && idbTier.isAvailable()) {
				await idbTier.put(key, warmPayload);
				actualTarget = "idb";
			} else {
				actualTarget = "cold";
			}
		} else if (target === "idb") {
			if (idbTier && idbTier.isAvailable()) {
				await idbTier.put(key, warmPayload);
				if (memoryTier) {
					await memoryTier.delete(key);
				}
				actualTarget = "idb";
			} else {
				actualTarget = "cold";
			}
		} else if (target === "cold") {
			if (memoryTier) {
				await memoryTier.delete(key);
			}
			if (idbTier) {
				await idbTier.delete(key);
			}
		}

		// Step 2 (re-verify protection before clearing Redux): abort eviction if
		// the source became active, edited, loading, or updated during async write.
		const latestState = attachedStore.getState();
		const latestSource = getSourcesState(latestState)[sourceId];
		if (
			!latestSource ||
			latestSource.data !== snapshotData ||
			latestSource.isLoading
		) {
			return null;
		}
		if (!opts.force) {
			if (hasFeatureSourceLocalEdits(latestSource)) {
				return null;
			}
			const latestProtected = computeProtected(latestState);
			if (latestProtected.has(sourceId)) {
				return null;
			}
		}

		// Step 3: evict hot payload from Redux.
		attachedStore.dispatch(
			evictFeatureSourceData(controllerName, sourceId, {
				force: opts.force,
			}),
		);
		demotedSourceIds.add(sourceId);
		refreshHotTrackers(attachedStore.getState());

		if (actualTarget === "memory") {
			metrics.demotions.hotToMemory += 1;
		} else if (actualTarget === "idb") {
			metrics.demotions.hotToIdb += 1;
		} else {
			metrics.demotions.hotToCold += 1;
		}
		metrics.demotions.total += 1;
		emit({
			type: "demote",
			from: "hot",
			to: actualTarget,
			key,
			sourceId,
			bytes,
		});

		metrics.evictions.hot += 1;
		metrics.evictions.total += 1;
		emit({
			type: "evict",
			tier: "hot",
			key,
			sourceId,
			bytes,
			reason: opts.reason,
		});

		return actualTarget;
	}

	async function runHotBudgetEnforcement(): Promise<HotEvictionResult> {
		if (!attachedStore || !hotOptions) {
			return {
				evictedSourceIds: [],
				demotedTo: {},
				remainingBytes: metrics.estimatedBytes.hot,
				protectedOverflow: false,
			};
		}

		const state = attachedStore.getState();
		const {hotBytes} = refreshHotTrackers(state);
		const maxBytes = Math.max(0, hotOptions.maxBytes);
		if (hotBytes <= maxBytes) {
			return {
				evictedSourceIds: [],
				demotedTo: {},
				remainingBytes: hotBytes,
				protectedOverflow: false,
			};
		}

		const sources = getSourcesState(state);
		const protectedSources = computeProtected(state);

		const candidates = Object.entries(sources)
			.filter(
				(entry): entry is [string, FeatureSourceState] =>
					entry[1] != null && entry[1].data != null,
			)
			.map(([id, source]) => {
				const tracker = hotTrackers.get(id);
				const bytes = tracker?.bytes ?? estimateBytes(source.data);
				const isProtected =
					protectedSources.has(id) || !canEvictSourceType(source);
				return {
					id,
					bytes,
					lastAccessSeq: tracker?.lastAccessSeq ?? 0,
					frequency: tracker?.frequency ?? 1,
					reloadCostMs:
						tracker?.reloadCostMs ?? DEFAULT_RELOAD_COST_MS,
					protected: isProtected,
				};
			});

		const plan = planEvictions(candidates, {
			maxBytes,
			hysteresisRatio:
				hotOptions.hysteresisRatio ?? DEFAULT_HYSTERESIS_RATIO,
			policy: hotOptions.evictionPolicy ?? "lru",
			inflationL: hotInflationL,
		});
		hotInflationL = plan.nextInflationL;

		const evictedSourceIds: string[] = [];
		const demotedTo: Record<string, "memory" | "idb" | "cold"> = {};

		for (const victimId of plan.evictIds) {
			const destination = await demoteSourceFromHot(victimId, {
				reason: "budget",
			});
			if (destination) {
				evictedSourceIds.push(victimId);
				demotedTo[victimId] = destination;
			}
		}

		const finalHotBytes = refreshHotTrackers(
			attachedStore.getState(),
		).hotBytes;
		return {
			evictedSourceIds,
			demotedTo,
			remainingBytes: finalHotBytes,
			protectedOverflow: finalHotBytes > maxBytes,
		};
	}

	function scheduleHotEnforcement(
		extraProtectedIds: readonly string[] = [],
	): Promise<HotEvictionResult> {
		for (const id of extraProtectedIds) {
			transientProtectedSources.add(id);
		}
		if (enforcementScheduled) {
			return hotEnforcementChain;
		}
		enforcementScheduled = true;
		hotEnforcementChain = hotEnforcementChain
			.catch(() => ({
				evictedSourceIds: [],
				demotedTo: {},
				remainingBytes: metrics.estimatedBytes.hot,
				protectedOverflow: false,
			}))
			.then(async () => {
				await Promise.resolve();
				enforcementScheduled = false;
				try {
					return await runHotBudgetEnforcement();
				} finally {
					for (const id of extraProtectedIds) {
						transientProtectedSources.delete(id);
					}
				}
			});
		return hotEnforcementChain;
	}

	function evaluateEntryFreshness(
		entry: FeatureSourceCacheEntry,
		key: string,
		url: string,
	): FreshnessDecision {
		const currentNow = now();
		const baseDecision = evaluateFreshness({
			fetchedAt: entry.fetchedAt,
			ageSec: entry.ageSec,
			date: entry.date,
			cacheControl: entry.cacheControl,
			expires: entry.expires,
			shared: sharedCache,
			ttl: ttlPolicy,
			now: currentNow,
		});
		if (!coldOptions.shouldRevalidate) {
			return baseDecision;
		}
		const override = coldOptions.shouldRevalidate(entry, {
			key,
			url,
			now: currentNow,
			freshness: baseDecision,
		});
		if (override === true) {
			return "must-revalidate";
		}
		if (override === false) {
			return "fresh";
		}
		return override;
	}

	async function readWarmEntry(
		key: string,
		sourceId?: string,
	): Promise<{
		entry: FeatureSourceCacheEntry;
		tier: "memory" | "idb";
	} | null> {
		if (memoryTier) {
			const memEntry = await memoryTier.get(key);
			if (memEntry) {
				metrics.hits.memory += 1;
				metrics.hits.total += 1;
				lastWarmServeTierByKey.set(key, "memory");
				emit({
					type: "hit",
					tier: "memory",
					key,
					sourceId,
					bytes: memEntry.bytes,
				});
				return {entry: memEntry, tier: "memory"};
			}
		}

		if (idbTier && idbTier.isAvailable()) {
			const idbEntry = await idbTier.get(key);
			if (idbEntry) {
				metrics.hits.idb += 1;
				metrics.hits.total += 1;
				lastWarmServeTierByKey.set(key, "idb");
				emit({
					type: "hit",
					tier: "idb",
					key,
					sourceId,
					bytes: idbEntry.bytes,
				});
				if (memoryTier) {
					await memoryTier.put(key, {
						data: idbEntry.data,
						fetchedAt: idbEntry.fetchedAt,
						ageSec: idbEntry.ageSec,
						etag: idbEntry.etag,
						lastModified: idbEntry.lastModified,
						cacheControl: idbEntry.cacheControl,
						expires: idbEntry.expires,
						date: idbEntry.date,
						bytes: idbEntry.bytes,
					});
					metrics.promotions.idbToMemory += 1;
					metrics.promotions.total += 1;
					emit({
						type: "promote",
						from: "idb",
						to: "memory",
						key,
						sourceId,
						bytes: idbEntry.bytes,
					});
				}
				return {entry: idbEntry, tier: "idb"};
			}
		}

		return null;
	}

	async function executeColdFetch(params: {
		key: string;
		url: string;
		existing: FeatureSourceCacheEntry | null;
		forceRefresh: boolean;
		writeGeneration: CacheWriteGeneration;
		signal?: AbortSignal;
		sourceId?: string;
	}): Promise<{
		data: FeatureSourceData | undefined;
		notModified: boolean;
		fetchedAt: number;
		bytes: number;
	}> {
		const {
			key,
			url,
			existing,
			forceRefresh,
			writeGeneration,
			signal,
			sourceId,
		} = params;

		let resultMeta: {
			notModified: boolean;
			fetchedAt: number;
			bytes: number;
		} = {
			notModified: false,
			fetchedAt: now(),
			bytes: 0,
		};

		const data = await singleFlightIfShareable(
			cacheApi,
			key,
			async (flightSignal) => {
				const fetchStart = now();
				const response = await fetchDocument(url, {
					ifNoneMatch: forceRefresh ? undefined : existing?.etag,
					ifModifiedSince: forceRefresh
						? undefined
						: existing?.lastModified,
					...(flightSignal ? {signal: flightSignal} : {}),
				});
				const elapsedMs = Math.max(1, now() - fetchStart);
				if (sourceId) {
					const tracker = hotTrackers.get(sourceId);
					if (tracker) {
						tracker.reloadCostMs = elapsedMs;
					}
				}

				const cacheControl =
					response.notModified && existing
						? (response.cacheControl ?? existing.cacheControl)
						: response.cacheControl;
				const share = isShareableCachedResponse({
					cacheControl,
					shared: sharedCache,
				});

				if (response.notModified && existing) {
					metrics.revalidations.notModified += 1;
					emit({
						type: "revalidate",
						outcome: "not-modified",
						key,
						url,
					});

					const responseFetchedAt = hasCustomClock
						? now()
						: response.fetchedAt;
					const updatedEntry: Omit<
						FeatureSourceCacheEntry,
						"key" | "tier"
					> = {
						data: existing.data,
						fetchedAt: responseFetchedAt,
						ageSec: response.ageSec,
						date: response.date,
						etag: response.etag ?? existing.etag,
						lastModified:
							response.lastModified ?? existing.lastModified,
						cacheControl,
						expires: response.expires ?? existing.expires,
						bytes: existing.bytes,
					};

					await withDocumentCacheWrite(cacheApi, async () => {
						if (
							!isCacheWriteGenerationCurrent(
								cacheApi,
								url,
								writeGeneration,
							)
						) {
							return;
						}
						if (
							shouldPersistDocumentCache({
								cacheControl: updatedEntry.cacheControl,
								expires: updatedEntry.expires,
								fetchedAt: updatedEntry.fetchedAt,
								date: updatedEntry.date,
								ageSec: updatedEntry.ageSec,
								shared: sharedCache,
								ttl: ttlPolicy,
							})
						) {
							await persistWarmEntry(key, updatedEntry);
						} else {
							await cacheApi.delete(key);
						}
					});

					rememberLoadTime(existing.data, responseFetchedAt);
					resultMeta = {
						notModified: true,
						fetchedAt: responseFetchedAt,
						bytes: existing.bytes,
					};
					return {value: existing.data, share};
				}

				if (existing) {
					metrics.revalidations.refreshed += 1;
					emit({
						type: "revalidate",
						outcome: "refreshed",
						key,
						url,
					});
				}

				const payload = response.data;
				if (!payload) {
					resultMeta = {
						notModified: false,
						fetchedAt: response.fetchedAt,
						bytes: 0,
					};
					return {value: undefined, share};
				}

				const responseFetchedAt = hasCustomClock
					? now()
					: response.fetchedAt;
				const bytes = estimateBytes(payload);
				const entryToStore: Omit<
					FeatureSourceCacheEntry,
					"key" | "tier"
				> = {
					data: payload,
					fetchedAt: responseFetchedAt,
					ageSec: response.ageSec,
					date: response.date,
					etag: response.etag,
					lastModified: response.lastModified,
					cacheControl: response.cacheControl,
					expires: response.expires,
					bytes,
				};

				await withDocumentCacheWrite(cacheApi, async () => {
					if (
						!isCacheWriteGenerationCurrent(
							cacheApi,
							url,
							writeGeneration,
						)
					) {
						return;
					}
					if (
						shouldPersistDocumentCache({
							cacheControl: entryToStore.cacheControl,
							expires: entryToStore.expires,
							fetchedAt: entryToStore.fetchedAt,
							date: entryToStore.date,
							ageSec: entryToStore.ageSec,
							shared: sharedCache,
							ttl: ttlPolicy,
						})
					) {
						await persistWarmEntry(key, entryToStore);
					} else {
						await cacheApi.delete(key);
					}
				});

				rememberLoadTime(payload, responseFetchedAt);
				resultMeta = {
					notModified: false,
					fetchedAt: responseFetchedAt,
					bytes,
				};
				return {value: payload, share};
			},
			sharedCache,
			ttlPolicy,
			{
				signal,
				onCoalesce(waiters) {
					metrics.coalescedFlights += 1;
					emit({type: "coalesce", key, waiters});
				},
				onAbort(abortedFlight) {
					metrics.abortedRequests += 1;
					emit({type: "abort", key, abortedFlight});
				},
			},
		);

		return {
			data,
			notModified: resultMeta.notModified,
			fetchedAt: resultMeta.fetchedAt,
			bytes: resultMeta.bytes,
		};
	}

	async function hydrateReduxHotTier(
		sourceId: string,
		data: FeatureSourceData | undefined,
		loadedAt: number,
		fromTier: "memory" | "idb" | "cold",
		key: string,
	): Promise<void> {
		if (!attachedStore || !data) {
			return;
		}
		const controllerName = getControllerName();
		const bytes = estimateBytes(data);

		internalStoreHydrations.add(sourceId);
		transientProtectedSources.add(sourceId);
		try {
			attachedStore.dispatch(
				withPath(
					{
						type: FEATURE_SOURCE_DATA,
						id: sourceId,
						data,
						loadedAt,
					},
					[controllerName],
				),
			);
		} finally {
			internalStoreHydrations.delete(sourceId);
		}

		if (fromTier === "memory") {
			metrics.promotions.memoryToHot += 1;
		} else if (fromTier === "idb") {
			metrics.promotions.idbToHot += 1;
		} else {
			metrics.promotions.coldToHot += 1;
		}
		metrics.promotions.total += 1;
		emit({
			type: "promote",
			from: fromTier,
			to: "hot",
			key,
			sourceId,
			bytes,
		});

		try {
			if (hotOptions && hotOptions.autoDemoteOnLoad !== false) {
				await cacheApi.enforceHotBudget();
			}
		} finally {
			transientProtectedSources.delete(sourceId);
		}
	}

	async function resolveWarmOrCold(params: {
		url: string;
		key: string;
		sourceId?: string;
		options?: TieredLoadOptions;
	}): Promise<{
		data: FeatureSourceData | undefined;
		tier: "memory" | "idb" | "cold";
		revalidated: boolean;
		fetchedAt: number;
	}> {
		const {url, key, sourceId, options: loadOptions = {}} = params;
		const {forceRefresh = false, useCache = true, signal} = loadOptions;

		if (signal?.aborted) {
			metrics.abortedRequests += 1;
			emit({type: "abort", key, abortedFlight: false});
			throw createAbortError(signal.reason);
		}

		const resolvedUrl = resolveXhrJsonUrl(url);

		if (useCache === false) {
			metrics.misses += 1;
			emit({type: "miss", key, sourceId, url: resolvedUrl});
			let gen!: CacheWriteGeneration;
			await withDocumentCacheWrite(cacheApi, () => {
				bumpDocumentCacheGeneration(cacheApi, [resolvedUrl]);
				gen = captureCacheWriteGeneration(cacheApi, resolvedUrl);
				return Promise.resolve();
			});
			const result = await executeColdFetch({
				key,
				url: resolvedUrl,
				existing: null,
				forceRefresh: true,
				writeGeneration: gen,
				signal,
				sourceId,
			});
			await cacheApi.delete(key);
			return {
				data: result.data,
				tier: "cold",
				revalidated: false,
				fetchedAt: result.fetchedAt,
			};
		}

		const readGeneration = captureCacheWriteGeneration(
			cacheApi,
			resolvedUrl,
		);
		const warmHit = forceRefresh
			? null
			: await readWarmEntry(key, sourceId);

		const usableWarm =
			warmHit &&
			isCacheWriteGenerationCurrent(
				cacheApi,
				resolvedUrl,
				readGeneration,
			) &&
			canServeDocumentCacheEntry({
				cacheControl: warmHit.entry.cacheControl,
				shared: sharedCache,
			})
				? warmHit
				: null;

		if (usableWarm && useCache === "only") {
			return {
				data: usableWarm.entry.data,
				tier: usableWarm.tier,
				revalidated: false,
				fetchedAt: usableWarm.entry.fetchedAt,
			};
		}

		if (usableWarm) {
			const decision = evaluateEntryFreshness(
				usableWarm.entry,
				key,
				resolvedUrl,
			);
			if (decision === "fresh") {
				return {
					data: usableWarm.entry.data,
					tier: usableWarm.tier,
					revalidated: false,
					fetchedAt: usableWarm.entry.fetchedAt,
				};
			}

			if (decision === "stale-while-revalidate") {
				metrics.revalidations.staleWhileRevalidate += 1;
				emit({
					type: "revalidate",
					outcome: "stale-while-revalidate",
					key,
					url: resolvedUrl,
				});
				void executeColdFetch({
					key,
					url: resolvedUrl,
					existing: usableWarm.entry,
					forceRefresh: false,
					writeGeneration: readGeneration,
					sourceId,
				}).catch(() => undefined);
				return {
					data: usableWarm.entry.data,
					tier: usableWarm.tier,
					revalidated: false,
					fetchedAt: usableWarm.entry.fetchedAt,
				};
			}

			try {
				const revalidated = await executeColdFetch({
					key,
					url: resolvedUrl,
					existing: usableWarm.entry,
					forceRefresh: false,
					writeGeneration: readGeneration,
					signal,
					sourceId,
				});
				return {
					data: revalidated.data,
					tier: revalidated.notModified ? usableWarm.tier : "cold",
					revalidated: true,
					fetchedAt: revalidated.fetchedAt,
				};
			} catch (err) {
				if (
					!isAbortError(err) &&
					allowsStaleIfErrorForFailure(err) &&
					allowsStaleOnError({
						fetchedAt: usableWarm.entry.fetchedAt,
						ageSec: usableWarm.entry.ageSec,
						date: usableWarm.entry.date,
						cacheControl: usableWarm.entry.cacheControl,
						expires: usableWarm.entry.expires,
						shared: sharedCache,
						ttl: ttlPolicy,
						now: now(),
					})
				) {
					metrics.revalidations.staleIfError += 1;
					emit({
						type: "revalidate",
						outcome: "stale-if-error",
						key,
						url: resolvedUrl,
					});
					return {
						data: usableWarm.entry.data,
						tier: usableWarm.tier,
						revalidated: false,
						fetchedAt: usableWarm.entry.fetchedAt,
					};
				}
				throw err;
			}
		}

		if (useCache === "only") {
			throw new Error(ERROR_COLD_CACHE);
		}

		metrics.misses += 1;
		emit({type: "miss", key, sourceId, url: resolvedUrl});

		let writeGeneration: CacheWriteGeneration;
		if (forceRefresh) {
			await withDocumentCacheWrite(cacheApi, () => {
				bumpDocumentCacheGeneration(cacheApi, [resolvedUrl]);
				writeGeneration = captureCacheWriteGeneration(
					cacheApi,
					resolvedUrl,
				);
				return Promise.resolve();
			});
		} else {
			writeGeneration = readGeneration;
		}

		const fetched = await executeColdFetch({
			key,
			url: resolvedUrl,
			existing: null,
			forceRefresh,
			writeGeneration: writeGeneration!,
			signal,
			sourceId,
		});
		return {
			data: fetched.data,
			tier: "cold",
			revalidated: false,
			fetchedAt: fetched.fetchedAt,
		};
	}

	const cacheApi: TieredFeatureSourceCache = {
		async get(key) {
			const hit = await readWarmEntry(key);
			if (hit) {
				return hit.entry;
			}
			metrics.misses += 1;
			lastWarmServeTierByKey.set(key, "cold");
			emit({type: "miss", key});
			return null;
		},

		async put(key, entry) {
			await persistWarmEntry(key, entry);
		},

		async delete(key) {
			documentMetaByKey.delete(key);
			lastWarmServeTierByKey.delete(key);
			if (memoryTier) {
				await memoryTier.delete(key);
			}
			if (idbTier) {
				await idbTier.delete(key);
			}
			syncWarmByteGauges();
		},

		async estimateTotalBytes() {
			const memBytes = memoryTier
				? await memoryTier.estimateTotalBytes()
				: 0;
			const idbBytes = idbTier ? await idbTier.estimateTotalBytes() : 0;
			syncWarmByteGauges();
			return memBytes + idbBytes;
		},

		async evictLRU(targetBytes) {
			const safeTarget = Math.max(0, targetBytes);
			const evicted: string[] = [];
			if (memoryTier) {
				const memEvicted = await memoryTier.evictLRU(safeTarget);
				evicted.push(...memEvicted);
			}
			const totalAfterMem = await cacheApi.estimateTotalBytes();
			if (idbTier && totalAfterMem > safeTarget) {
				const memNow = memoryTier ? memoryTier.getTotalBytesSync() : 0;
				const idbTarget = Math.max(0, safeTarget - memNow);
				const idbEvicted = await idbTier.evictLRU(idbTarget);
				evicted.push(...idbEvicted);
			}
			syncWarmByteGauges();
			return [...new Set(evicted)];
		},

		keys() {
			const all = new Set<string>();
			if (memoryTier) {
				for (const k of memoryTier.keys()) {
					all.add(k);
				}
			}
			if (idbTier) {
				for (const k of idbTier.keys()) {
					all.add(k);
				}
			}
			return [...all];
		},

		async allKeys() {
			const all = new Set<string>(cacheApi.keys());
			if (idbTier) {
				for (const k of await idbTier.allKeys()) {
					all.add(k);
				}
			}
			return [...all];
		},

		attachToStore(store, overrides) {
			if (unsubscribeStore) {
				unsubscribeStore();
				unsubscribeStore = null;
			}
			attachedStore = store;
			if (overrides) {
				hotOptions = {
					maxBytes: hotOptions?.maxBytes ?? 8 * 1024 * 1024,
					...hotOptions,
					...overrides,
				};
			}

			refreshHotTrackers(store.getState());
			let previousProtected = computeProtected(store.getState());

			const unsubscribe = store.subscribe(() => {
				if (!attachedStore) {
					return;
				}
				const state = attachedStore.getState();
				const {hotBytes, newlyLoadedIds} = refreshHotTrackers(state);

				if (
					hotOptions &&
					hotOptions.autoDemoteOnLoad !== false &&
					newlyLoadedIds.length > 0 &&
					hotBytes > hotOptions.maxBytes
				) {
					void scheduleHotEnforcement(newlyLoadedIds);
				}

				if (hotOptions?.autoPromoteOnVisible) {
					const nextProtected = computeProtected(state);
					const sources = getSourcesState(state);
					for (const [sourceId, reasons] of nextProtected) {
						if (
							reasons.has("visible") &&
							!previousProtected.get(sourceId)?.has("visible") &&
							demotedSourceIds.has(sourceId)
						) {
							const src = sources[sourceId];
							if (
								src &&
								!src.data &&
								!src.isLoading &&
								!src.error
							) {
								demotedSourceIds.delete(sourceId);
								void attachedStore.dispatch(
									loadFeatureSourceAction(
										getControllerName(),
										sourceId,
									),
								);
							}
						}
					}
					previousProtected = nextProtected;
				}
			});

			unsubscribeStore = () => {
				unsubscribe();
				attachedStore = null;
				unsubscribeStore = null;
			};
			return unsubscribeStore;
		},

		async load(sourceId, loadOptions = {}) {
			if (!attachedStore) {
				throw new Error(
					"TieredFeatureSourceCache.load() requires attachToStore(store) first.",
				);
			}
			const sources = getSourcesState();
			const source = sources[sourceId];
			if (!source) {
				throw new Error(`Feature source "${sourceId}" not found.`);
			}

			const {forceRefresh = false, useCache = true, signal} = loadOptions;
			const key = cacheKeyForSource(sourceId, source);

			if (signal?.aborted) {
				metrics.abortedRequests += 1;
				emit({type: "abort", key, abortedFlight: false});
				throw createAbortError(signal.reason);
			}

			// Hot tier hit in Redux working set.
			if (!forceRefresh && useCache !== false && source.data) {
				const tracker = hotTrackers.get(sourceId);
				const bytes = tracker?.bytes ?? estimateBytes(source.data);
				hotTrackers.set(sourceId, {
					lastAccessSeq: ++hotAccessSeq,
					frequency: (tracker?.frequency ?? 0) + 1,
					reloadCostMs:
						tracker?.reloadCostMs ?? DEFAULT_RELOAD_COST_MS,
					bytes,
					dataRef: source.data,
				});
				metrics.hits.hot += 1;
				metrics.hits.total += 1;
				emit({
					type: "hit",
					tier: "hot",
					key,
					sourceId,
					bytes,
				});
				return {
					data: source.data,
					tier: "hot",
					revalidated: false,
				};
			}

			// Non-xhr-json source demoted into a warm tier.
			if (source.type !== "xhr-json" || !source.url) {
				const warm = await readWarmEntry(key, sourceId);
				if (warm) {
					await hydrateReduxHotTier(
						sourceId,
						warm.entry.data,
						warm.entry.fetchedAt,
						warm.tier,
						key,
					);
					return {
						data: warm.entry.data,
						tier: warm.tier,
						revalidated: false,
					};
				}
				if (useCache === "only") {
					throw new Error(ERROR_COLD_CACHE);
				}
				metrics.misses += 1;
				emit({type: "miss", key, sourceId});
				return {
					data: source.data ?? undefined,
					tier: "cold",
					revalidated: false,
				};
			}

			const resolved = await resolveWarmOrCold({
				url: source.url,
				key,
				sourceId,
				options: loadOptions,
			});

			if (resolved.data) {
				await hydrateReduxHotTier(
					sourceId,
					resolved.data,
					resolved.fetchedAt,
					resolved.tier,
					key,
				);
			}

			return {
				data: resolved.data,
				tier: resolved.tier,
				revalidated: resolved.revalidated,
			};
		},

		async fetchDocument(url, fetchOptions = {}) {
			const resolvedUrl = resolveXhrJsonUrl(url);
			const key =
				fetchOptions.key ??
				buildDocumentCacheKey({url: resolvedUrl, revision});
			const resolved = await resolveWarmOrCold({
				url: resolvedUrl,
				key,
				options: fetchOptions,
			});
			return {
				data: resolved.data,
				tier: resolved.tier,
				revalidated: resolved.revalidated,
			};
		},

		pin(sourceId, token) {
			const effectiveToken = token ?? `__pin_${++pinSeq}`;
			let tokens = pinTokensBySource.get(sourceId);
			if (!tokens) {
				tokens = new Set();
				pinTokensBySource.set(sourceId, tokens);
			}
			tokens.add(effectiveToken);
			return () => {
				cacheApi.unpin(sourceId, effectiveToken);
			};
		},

		unpin(sourceId, token) {
			if (token === undefined) {
				pinTokensBySource.delete(sourceId);
				return;
			}
			const tokens = pinTokensBySource.get(sourceId);
			if (!tokens) {
				return;
			}
			tokens.delete(token);
			if (tokens.size === 0) {
				pinTokensBySource.delete(sourceId);
			}
		},

		getPinnedSourceIds() {
			return [...getPinnedIdsSet()];
		},

		getProtectedSources(state) {
			const targetState = state ?? attachedStore?.getState();
			if (!targetState) {
				const pinnedOnly: ProtectedFeatureSources = new Map();
				for (const id of getPinnedIdsSet()) {
					pinnedOnly.set(id, new Set(["pinned"]));
				}
				return pinnedOnly;
			}
			return computeProtected(targetState);
		},

		enforceHotBudget() {
			hotEnforcementChain = hotEnforcementChain
				.catch(() => ({
					evictedSourceIds: [],
					demotedTo: {},
					remainingBytes: metrics.estimatedBytes.hot,
					protectedOverflow: false,
				}))
				.then(() => runHotBudgetEnforcement());
			return hotEnforcementChain;
		},

		async demote(sourceId, demoteOptions = {}) {
			const result = await demoteSourceFromHot(sourceId, {
				targetTier: demoteOptions.targetTier,
				force: demoteOptions.force,
				reason: "budget",
			});
			return result !== null;
		},

		async invalidate(target: TieredInvalidateTarget) {
			const normalized =
				typeof target === "string"
					? {
							sourceId:
								attachedStore &&
								Object.hasOwn(getSourcesState(), target)
									? target
									: undefined,
							key:
								target.startsWith("doc:") ||
								target.startsWith("src:")
									? target
									: undefined,
							url:
								target.startsWith("http://") ||
								target.startsWith("https://") ||
								target.startsWith("/")
									? target
									: undefined,
						}
					: target;

			const keysToRemove = new Set<string>();
			const urlsToBump = new Set<string>();
			const sourceIdsToEvict = new Set<string>();
			const sources = getSourcesState();

			if (normalized.sourceId) {
				const source = sources[normalized.sourceId];
				sourceIdsToEvict.add(normalized.sourceId);
				if (source) {
					keysToRemove.add(
						cacheKeyForSource(normalized.sourceId, source),
					);
					if (source.type === "xhr-json" && source.url) {
						urlsToBump.add(resolveXhrJsonUrl(source.url));
					}
				}
			}
			if (normalized.url) {
				const resolved = resolveXhrJsonUrl(normalized.url);
				urlsToBump.add(resolved);
				keysToRemove.add(
					buildDocumentCacheKey({url: resolved, revision}),
				);
				for (const key of await cacheApi.allKeys()) {
					if (documentCacheKeyMatchesUrl(key, resolved)) {
						keysToRemove.add(key);
					}
				}
				for (const [id, src] of Object.entries(sources)) {
					if (
						src?.type === "xhr-json" &&
						src.url &&
						resolveXhrJsonUrl(src.url) === resolved
					) {
						sourceIdsToEvict.add(id);
					}
				}
			}
			if (normalized.key) {
				keysToRemove.add(normalized.key);
			}

			const removedKeys = [...keysToRemove];
			await withDocumentCacheWrite(cacheApi, async () => {
				if (urlsToBump.size > 0) {
					bumpDocumentCacheGeneration(cacheApi, [...urlsToBump]);
				}
				for (const key of removedKeys) {
					await cacheApi.delete(key);
				}
			});

			const evictHot =
				normalized.evictHot ?? normalized.sourceId !== undefined;
			const evictedSources: string[] = [];
			if (evictHot && attachedStore) {
				const controllerName = getControllerName();
				for (const id of sourceIdsToEvict) {
					const src = getSourcesState()[id];
					if (!src?.data) {
						continue;
					}
					const bytes =
						hotTrackers.get(id)?.bytes ?? estimateBytes(src.data);
					attachedStore.dispatch(
						evictFeatureSourceData(controllerName, id, {
							force: normalized.force,
						}),
					);
					const after = getSourcesState()[id];
					if (!after?.data) {
						evictedSources.push(id);
						metrics.evictions.hot += 1;
						metrics.evictions.total += 1;
						emit({
							type: "evict",
							tier: "hot",
							key: cacheKeyForSource(id, src),
							sourceId: id,
							bytes,
							reason: "invalidate",
						});
					}
				}
				refreshHotTrackers(attachedStore.getState());
			}

			emit({
				type: "invalidate",
				keys: removedKeys,
				sourceIds: evictedSources,
			});
			return removedKeys;
		},

		async purge(urls, purgeOptions = {}) {
			const uniqueUrls = [
				...new Set(
					(urls ?? [])
						.map((u) => u.trim())
						.filter(Boolean)
						.map((u) => resolveXhrJsonUrl(u)),
				),
			];

			const removedKeys = await withDocumentCacheWrite(
				cacheApi,
				async () => {
					bumpDocumentCacheGeneration(cacheApi, uniqueUrls);
					const existingKeys = await cacheApi.allKeys();
					const matched =
						uniqueUrls.length === 0
							? existingKeys
							: existingKeys.filter((key) =>
									uniqueUrls.some((url) =>
										documentCacheKeyMatchesUrl(key, url),
									),
								);
					for (const key of matched) {
						await cacheApi.delete(key);
					}
					return matched;
				},
			);

			if (purgeOptions.evictHot && attachedStore) {
				const controllerName = getControllerName();
				const sources = getSourcesState();
				for (const [id, src] of Object.entries(sources)) {
					if (!src?.data) {
						continue;
					}
					const matches =
						uniqueUrls.length === 0 ||
						(src.type === "xhr-json" &&
							typeof src.url === "string" &&
							uniqueUrls.includes(resolveXhrJsonUrl(src.url)));
					if (!matches) {
						continue;
					}
					const bytes =
						hotTrackers.get(id)?.bytes ?? estimateBytes(src.data);
					attachedStore.dispatch(
						evictFeatureSourceData(controllerName, id, {
							force: purgeOptions.force,
						}),
					);
					const after = getSourcesState()[id];
					if (!after?.data) {
						metrics.evictions.hot += 1;
						metrics.evictions.total += 1;
						emit({
							type: "evict",
							tier: "hot",
							key: cacheKeyForSource(id, src),
							sourceId: id,
							bytes,
							reason: "purge",
						});
					}
				}
				refreshHotTrackers(attachedStore.getState());
			}

			emit({type: "purge", keys: removedKeys, urls});
			return removedKeys;
		},

		async clear(clearOptions = {}) {
			await withDocumentCacheWrite(cacheApi, async () => {
				bumpDocumentCacheGeneration(cacheApi);
				documentMetaByKey.clear();
				lastWarmServeTierByKey.clear();
				memoryTier?.clear();
				if (idbTier) {
					await idbTier.clear();
				}
				syncWarmByteGauges();
			});

			const evictedHotIds: string[] = [];
			if (clearOptions.evictHot && attachedStore) {
				const controllerName = getControllerName();
				const sources = getSourcesState();
				const protectedSources = clearOptions.force
					? new Map()
					: computeProtected(attachedStore.getState());
				for (const [id, src] of Object.entries(sources)) {
					if (!src?.data) {
						continue;
					}
					if (!clearOptions.force && protectedSources.has(id)) {
						continue;
					}
					const bytes =
						hotTrackers.get(id)?.bytes ?? estimateBytes(src.data);
					attachedStore.dispatch(
						evictFeatureSourceData(controllerName, id, {
							force: clearOptions.force,
						}),
					);
					const after = getSourcesState()[id];
					if (!after?.data) {
						evictedHotIds.push(id);
						metrics.evictions.hot += 1;
						metrics.evictions.total += 1;
						emit({
							type: "evict",
							tier: "hot",
							key: cacheKeyForSource(id, src),
							sourceId: id,
							bytes,
							reason: "clear",
						});
					}
				}
				refreshHotTrackers(attachedStore.getState());
			}

			emit({type: "clear", evictedHotIds});
		},

		getMetrics() {
			if (attachedStore) {
				refreshHotTrackers(attachedStore.getState());
			}
			syncWarmByteGauges();
			return cloneMetrics(metrics);
		},

		resetMetrics() {
			const currentBytes = {
				hot: metrics.estimatedBytes.hot,
				hotPeak: metrics.estimatedBytes.hot,
				memory: memoryTier ? memoryTier.getTotalBytesSync() : 0,
				idb: idbTier ? idbTier.getTotalBytesSync() : 0,
			};
			const empty = createEmptyMetrics();
			Object.assign(metrics, empty);
			metrics.estimatedBytes = currentBytes;
		},

		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},

		async dispose() {
			if (unsubscribeStore) {
				unsubscribeStore();
				unsubscribeStore = null;
			}
			await hotEnforcementChain.catch(() => undefined);
			idbTier?.close();
			listeners.clear();
		},
	};

	return cacheApi;
}
