export {
	buildCacheKey,
	buildDocumentCacheKey,
	documentCacheKeyMatchesUrl,
} from "./cache/build-cache-key";
export {
	purgeDocumentCacheEntries,
	type PurgeableFeatureSourceCache,
} from "./cache/purge";
export {
	CALIBRATED_MIN_JSON_LENGTH,
	DEFAULT_BYTES_PER_JSON_CHAR,
	GEOMETRY_CLASS_BASE_MULTIPLIERS,
	TWO_BYTE_STRING_CHAR_OVERHEAD,
	analyzeFeatureSourceBytes,
	estimateFeatureSourceBytes,
	estimateFeatureSourcesStateBytes,
	type FeatureSourceBytesEstimate,
	type FeatureSourceGeometryClass,
} from "./cache/estimate-bytes";
export {
	DEFAULT_EVICTION_HYSTERESIS,
	MAX_EVICTION_ENTRY_BYTES,
	MAX_GDSF_SCORE,
	MIN_EVICTION_SIZE_MB,
	computeGdsfScore,
	createGdsfEvictionPlanner,
	normalizeEvictionBytes,
	planGdsfEviction,
	type EvictionBudgetOptions,
	type EvictionCandidate,
	type EvictionPlan,
	type EvictionPolicy,
	type GdsfEntryState,
	type GdsfEvictionPlanner,
	type GdsfEvictionPlannerOptions,
	type PlanGdsfEvictionOptions,
	type ReloadCostMapping,
} from "./cache/eviction";
export {
	createMemoryFeatureSourceCache,
	type BudgetAwareMemoryFeatureSourceCache,
	type MemoryCacheEvictionOptions,
	type MemoryFeatureSourceCache,
} from "./cache/memory-cache";
export {
	collectProtectedSourcesFromState,
	computeProtectedSources,
	type CollectProtectedSourcesFromStateOptions,
	type ProtectionGraphInput,
	type ProtectionGraphResult,
	type ProtectionReason,
	type StringMapping,
	type StringRelationMap,
} from "./cache/protection-graph";
export {
	allowsStaleOnError,
	DEFAULT_CACHE_TTL,
	evaluateFreshness,
	parseCacheControl,
	cacheControlFromHeaders,
	resolveCacheTtlPolicy,
	shouldPersistDocumentCache,
	correctedInitialAgeSec,
	type CacheControlDirectives,
	type CacheTtlPolicy,
	type FreshnessDecision,
} from "./cache/http-freshness";
export {
	warmFeatureSourceUrl,
	type WarmFeatureSourceUrlOptions,
} from "./cache/warm";
export type {
	BuildCacheKeyInput,
	FeatureSourceCache,
	FeatureSourceCacheEntry,
	FeatureSourceCacheExtra,
	FeatureSourceCacheTier,
} from "./cache/types";
