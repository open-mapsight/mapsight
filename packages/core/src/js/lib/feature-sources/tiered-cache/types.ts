import type {
	CacheTtlPolicy,
	FreshnessDecision,
} from "@/lib/feature-sources/cache/http-freshness";
import type {PurgeableFeatureSourceCache} from "@/lib/feature-sources/cache/purge";
import type {FeatureSourceCacheEntry} from "@/lib/feature-sources/cache/types";
import type {
	XhrJsonConditionalRequest,
	XhrJsonFetchResult,
} from "@/lib/feature-sources/loaders/xhr-json-loader";
import type {FeatureSourceData} from "@/lib/feature-sources/types";
import type {EnhancedStore, State} from "@/types";

export type TieredCacheTier = "hot" | "memory" | "idb" | "cold";

export type TieredCacheEvictionPolicy = "lru" | "gdsf";

export type FeatureSourceGeometryClass =
	"point" | "line" | "collection" | "unknown";

export type TieredByteEstimate = {
	bytes: number;
	jsonLength: number;
	geometryClass: FeatureSourceGeometryClass;
	twoByteStringChars: number;
	calibrated: boolean;
};

export type FeatureSourceBytesEstimator = (
	data: FeatureSourceData | null | undefined,
) => number;

export type FeatureSourceProtectionReason =
	| "visible"
	| "selected"
	| "listed"
	| "loading"
	| "edited"
	| "pinned"
	| "combined-member"
	| "dependency"
	| "custom";

export type ProtectedFeatureSources = Map<
	string,
	Set<FeatureSourceProtectionReason>
>;

export type ProtectSourceResolver = (
	state: State,
	controllerName: string,
) => Iterable<string>;

export type HotTierOptions = {
	/** Maximum estimated L0 Redux working-set bytes before demotion triggers. */
	maxBytes: number;
	/**
	 * Fraction of `maxBytes` evicted down to when over budget (default `0.8`).
	 * Lowering slightly below `1.0` prevents back-to-back eviction thrashing.
	 */
	hysteresisRatio?: number;
	/** Eviction ordering strategy (`"lru"` default, or `"gdsf"` priority). */
	evictionPolicy?: TieredCacheEvictionPolicy;
	/** Feature sources controller slice name (default `"featureSources"`). */
	featureSourcesControllerName?: string;
	/** Map controller slice names inspected for visible layers. */
	mapControllerNames?: readonly string[];
	/** Feature selection controller slice names inspected for selected features. */
	selectionControllerNames?: readonly string[];
	/** Feature list controller slice names inspected for active lists. */
	listControllerNames?: readonly string[];
	/** Optional declared dependency graph (`sourceId -> dependencyIds`). */
	dependencies?: Readonly<Record<string, readonly string[]>>;
	/** Optional host hook returning additional protected feature-source ids. */
	getProtectedSourceIds?: ProtectSourceResolver;
	/**
	 * Automatically evaluate the hot byte budget after Redux updates load new
	 * feature-source payloads (default `true` when attached to a store).
	 */
	autoDemoteOnLoad?: boolean;
	/**
	 * Automatically dispatch `load()` when a previously demoted source becomes
	 * bound to a visible map layer again (default `false`).
	 */
	autoPromoteOnVisible?: boolean;
	/**
	 * Allow evicting non-`xhr-json` (`local`/`noop`) sources when a warm tier is
	 * available to store their demoted payload (default `false`).
	 */
	evictNonXhrSources?: boolean;
};

export type WarmMemoryTierOptions = {
	/** Enable bounded off-Redux memory cache (default `true`). */
	enabled?: boolean;
	/** Maximum byte budget for the warm memory tier (default 16 MiB). */
	maxBytes?: number;
	/** Optional maximum entry count for the warm memory tier. */
	maxEntries?: number;
	/** Eviction ordering strategy (`"lru"` default, or `"gdsf"`). */
	evictionPolicy?: TieredCacheEvictionPolicy;
	/** Eviction hysteresis ratio (default `0.8`). */
	hysteresisRatio?: number;
};

export type IndexedDbWritePolicy = "spill" | "write-through";

export type IndexedDbErrorOperation =
	"open" | "get" | "put" | "delete" | "evict" | "clear" | "keys";

export type IndexedDbFallbackReason =
	"unavailable" | "quota" | "private-browsing" | "corrupt" | "error";

export type IndexedDbTierOptions = {
	/** Enable optional IndexedDB warm tier (default `false`). */
	enabled?: boolean;
	/** IndexedDB database name (default `"mapsight-feature-source-cache"`). */
	dbName?: string;
	/** IndexedDB object store name (default `"documents"`). */
	storeName?: string;
	/** IndexedDB schema version (default `1`). */
	version?: number;
	/** Maximum byte budget retained in IndexedDB (default 50 MiB). */
	maxBytes?: number;
	/** Optional maximum entry count retained in IndexedDB. */
	maxEntries?: number;
	/** Optional key prefix to namespace entries within a shared store. */
	keyPrefix?: string;
	/**
	 * `"spill"` (default) writes to IndexedDB when entries demote out of warm
	 * memory (or straight from hot when memory is disabled).
	 * `"write-through"` also persists every `put` to IndexedDB immediately.
	 */
	writePolicy?: IndexedDbWritePolicy;
	/**
	 * Injectable `IDBFactory` (for tests or custom runtimes). Defaults safely to
	 * `globalThis.indexedDB` when available without throwing in SSR/Node.
	 */
	indexedDB?: IDBFactory | null;
	/** Optional error observer; adapter never throws on storage failures. */
	onError?: (
		error: unknown,
		context: {
			operation: IndexedDbErrorOperation;
			reason: IndexedDbFallbackReason;
			key?: string;
		},
	) => void;
};

export type ColdRevalidateContext = {
	key: string;
	url: string;
	now: number;
	freshness: FreshnessDecision;
};

export type ColdTierOptions = {
	/** Custom HTTP document fetcher (defaults to `fetchXhrJson`). */
	fetchDocument?: (
		url: string,
		request?: XhrJsonConditionalRequest,
	) => Promise<XhrJsonFetchResult>;
	/** Clamp / skip-persist TTL policy. */
	ttl?: Partial<CacheTtlPolicy>;
	/** Shared-cache semantics (defaults to `typeof window === "undefined"`). */
	shared?: boolean;
	/** Optional revision token included in document cache keys. */
	revision?: string;
	/**
	 * Optional hook overriding RFC 9111 freshness decisions. Returning `true`
	 * forces conditional revalidation (`"must-revalidate"`), returning `false`
	 * treats the entry as `"fresh"`, or return an explicit `FreshnessDecision`.
	 */
	shouldRevalidate?: (
		entry: FeatureSourceCacheEntry,
		context: ColdRevalidateContext,
	) => boolean | FreshnessDecision;
};

export type TieredCacheMetrics = {
	hits: {
		hot: number;
		memory: number;
		idb: number;
		total: number;
	};
	misses: number;
	revalidations: {
		notModified: number;
		refreshed: number;
		staleWhileRevalidate: number;
		staleIfError: number;
	};
	demotions: {
		hotToMemory: number;
		hotToIdb: number;
		memoryToIdb: number;
		hotToCold: number;
		total: number;
	};
	promotions: {
		memoryToHot: number;
		idbToMemory: number;
		idbToHot: number;
		coldToHot: number;
		total: number;
	};
	evictions: {
		hot: number;
		memory: number;
		idb: number;
		total: number;
	};
	coalescedFlights: number;
	abortedRequests: number;
	idbFallbacks: number;
	corruptedEntriesDropped: number;
	estimatedBytes: {
		hot: number;
		hotPeak: number;
		memory: number;
		idb: number;
	};
};

export type TieredCacheEvictReason =
	"budget" | "quota" | "corrupt" | "invalidate" | "purge" | "clear";

export type TieredCacheEvent =
	| {
			type: "hit";
			tier: "hot" | "memory" | "idb";
			key: string;
			sourceId?: string;
			bytes: number;
	  }
	| {
			type: "miss";
			key: string;
			sourceId?: string;
			url?: string;
	  }
	| {
			type: "demote";
			from: "hot" | "memory";
			to: "memory" | "idb" | "cold";
			key: string;
			sourceId?: string;
			bytes: number;
	  }
	| {
			type: "promote";
			from: "memory" | "idb" | "cold";
			to: "hot" | "memory";
			key: string;
			sourceId?: string;
			bytes: number;
	  }
	| {
			type: "evict";
			tier: "hot" | "memory" | "idb";
			key: string;
			sourceId?: string;
			bytes: number;
			reason: TieredCacheEvictReason;
	  }
	| {
			type: "revalidate";
			outcome:
				| "not-modified"
				| "refreshed"
				| "stale-while-revalidate"
				| "stale-if-error";
			key: string;
			url: string;
	  }
	| {
			type: "fallback";
			tier: "idb";
			reason: IndexedDbFallbackReason;
			key?: string;
			error?: unknown;
	  }
	| {
			type: "coalesce";
			key: string;
			waiters: number;
	  }
	| {
			type: "abort";
			key: string;
			abortedFlight: boolean;
	  }
	| {
			type: "invalidate";
			keys: string[];
			sourceIds: string[];
	  }
	| {
			type: "purge";
			keys: string[];
			urls?: readonly string[];
	  }
	| {
			type: "clear";
			evictedHotIds: string[];
	  };

export type TieredCacheTelemetryListener = (
	event: TieredCacheEvent,
	metrics: TieredCacheMetrics,
) => void;

export type TieredFeatureSourceCacheOptions = {
	/** Optional hot Redux working-set configuration. */
	hot?: HotTierOptions;
	/** Optional warm in-memory off-Redux tier configuration. */
	memory?: WarmMemoryTierOptions;
	/** Optional IndexedDB warm tier configuration (default disabled). */
	idb?: IndexedDbTierOptions;
	/** Optional cold HTTP rehydration configuration. */
	cold?: ColdTierOptions;
	/** Optional custom byte estimator (defaults to calibrated V8 L0 estimator). */
	estimateBytes?: FeatureSourceBytesEstimator;
	/** Optional clock override for deterministic tests. */
	now?: () => number;
	/** Optional synchronous telemetry event callback. */
	onEvent?: (event: TieredCacheEvent) => void;
	/** Optional telemetry callback receiving both the event and live metrics snapshot. */
	onMetrics?: (metrics: TieredCacheMetrics, event: TieredCacheEvent) => void;
};

export type HotEvictionResult = {
	evictedSourceIds: string[];
	demotedTo: Record<string, "memory" | "idb" | "cold">;
	remainingBytes: number;
	protectedOverflow: boolean;
};

export type TieredLoadOptions = {
	forceRefresh?: boolean;
	useCache?: boolean | "only";
	signal?: AbortSignal;
};

export type TieredLoadResult = {
	data: FeatureSourceData | undefined;
	tier: TieredCacheTier;
	revalidated: boolean;
};

export type TieredInvalidateTarget =
	| string
	| {
			sourceId?: string;
			key?: string;
			url?: string;
			evictHot?: boolean;
			force?: boolean;
	  };

export interface TieredFeatureSourceCache extends PurgeableFeatureSourceCache {
	/** Attach hot-tier Redux working-set tracking and eviction to a store. */
	attachToStore(
		store: EnhancedStore,
		hotOptions?: Partial<HotTierOptions>,
	): () => void;
	/** Load a source across hot -> memory -> idb -> cold HTTP with promotion. */
	load(
		sourceId: string,
		options?: TieredLoadOptions,
	): Promise<TieredLoadResult>;
	/** Standalone document fetch across memory -> idb -> cold HTTP. */
	fetchDocument(
		url: string,
		options?: TieredLoadOptions & {key?: string},
	): Promise<TieredLoadResult>;
	/** Pin a source so hot eviction never drops it; returns an unpin disposer. */
	pin(sourceId: string, token?: string): () => void;
	/** Release a pin token (or all pins for `sourceId` when `token` is omitted). */
	unpin(sourceId: string, token?: string): void;
	/** Currently pinned source ids. */
	getPinnedSourceIds(): string[];
	/** Compute currently protected feature sources from the attached store + pins. */
	getProtectedSources(state?: State): ProtectedFeatureSources;
	/** Evaluate hot byte budget and demote unprotected victims when over cap. */
	enforceHotBudget(): Promise<HotEvictionResult>;
	/** Explicitly demote one source out of Redux hot tier into a lower tier. */
	demote(
		sourceId: string,
		options?: {targetTier?: "memory" | "idb" | "cold"; force?: boolean},
	): Promise<boolean>;
	/** Invalidate one source, key, or URL across tiers (generation-safe). */
	invalidate(target: TieredInvalidateTarget): Promise<string[]>;
	/** Purge matching URLs (or all documents when omitted) across warm/hot tiers. */
	purge(
		urls?: readonly string[],
		options?: {evictHot?: boolean; force?: boolean},
	): Promise<string[]>;
	/** Clear warm tiers (and optionally evict hot Redux sources). */
	clear(options?: {evictHot?: boolean; force?: boolean}): Promise<void>;
	/** List all keys across memory and IndexedDB warm tiers. */
	allKeys(): Promise<string[]>;
	/** Current metrics and estimated-byte snapshot across all tiers. */
	getMetrics(): TieredCacheMetrics;
	/** Reset cumulative counters while retaining live estimated byte gauges. */
	resetMetrics(): void;
	/** Subscribe to live telemetry events; returns an unsubscribe function. */
	subscribe(listener: TieredCacheTelemetryListener): () => void;
	/** Detach store listeners and close IndexedDB handles. */
	dispose(): Promise<void>;
}
