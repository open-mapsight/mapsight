import {async, controlled, removeKey, withPath} from "@/lib/base/actions";
import {buildCacheKey} from "@/lib/feature-sources/cache/build-cache-key";
import {estimateFeatureSourceBytes} from "@/lib/feature-sources/cache/estimate-bytes";
import {
	allowsStaleOnError,
	canServeDocumentCacheEntry,
	correctedInitialAgeSec,
	evaluateFreshness,
	isShareableCachedResponse,
	shouldPersistDocumentCache,
} from "@/lib/feature-sources/cache/http-freshness";
import {
	type CacheWriteGeneration,
	bumpDocumentCacheGeneration,
	captureCacheWriteGeneration,
	isCacheWriteGenerationCurrent,
	singleFlightIfShareable,
	withDocumentCacheWrite,
} from "@/lib/feature-sources/cache/single-flight";
import type {
	FeatureSourceCache,
	FeatureSourceCacheEntry,
	FeatureSourceCacheExtra,
} from "@/lib/feature-sources/cache/types";
import {getLoadTime, rememberLoadTime} from "@/lib/feature-sources/load-time";
import * as combined from "@/lib/feature-sources/loaders/combined-loader";
import * as local from "@/lib/feature-sources/loaders/local-state-loader";
import type {LocalStateLoaderOptions} from "@/lib/feature-sources/loaders/local-state-loader";
import * as noop from "@/lib/feature-sources/loaders/noop-loader";
import * as xhrJson from "@/lib/feature-sources/loaders/xhr-json-loader";
import {
	type FailedRequest,
	RESUME_FEATURE_SOURCE_REFRESH,
	SUSPEND_FEATURE_SOURCE_REFRESH,
	getRefreshSchedule,
	isRefreshing,
} from "@/lib/feature-sources/refresh-schedule";
import {isDeviceOffline} from "@/lib/feature-sources/retry-delay";
import {
	ERROR_COLD_CACHE,
	hasFeatureSourceLoadError,
} from "@/lib/feature-sources/selectors";
import type {
	FeatureSourceData,
	FeatureSourceState,
	FeatureSourceType,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {Feature, FeatureId, Geometry, ThunkAction} from "@/types";

export {RESUME_FEATURE_SOURCE_REFRESH, SUSPEND_FEATURE_SOURCE_REFRESH};

function getLoader(type: FeatureSourceType) {
	switch (type) {
		case "local":
			return local;
		case "xhr-json":
			return xhrJson;
		case "combined":
			return combined;
		default:
			return noop;
	}
}

export const FEATURE_SOURCE_DATA = "MAPSIGHT_FEATURE_SOURCE_DATA";
export const FEATURE_SOURCE_DATA_UNDO = "MAPSIGHT_FEATURE_SOURCE_DATA_UNDO";
export const FEATURE_SOURCE_DATA_REDO = "MAPSIGHT_FEATURE_SOURCE_DATA_REDO";
export const FEATURE_SOURCE_DATA_ADD_FEATURE =
	"MAPSIGHT_FEATURE_SOURCE_DATA_ADD_FEATURE";
export const FEATURE_SOURCE_DATA_ADD_FEATURES =
	"MAPSIGHT_FEATURE_SOURCE_DATA_ADD_FEATURES";
export const FEATURE_SOURCE_DATA_UPDATE_FEATURE =
	"MAPSIGHT_FEATURE_SOURCE_DATA_UPDATE_FEATURE";
export const FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY =
	"MAPSIGHT_FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY";
export const FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY =
	"MAPSIGHT_FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY";
export const FEATURE_SOURCE_DATA_REMOVE_FEATURE =
	"MAPSIGHT_FEATURE_SOURCE_DATA_REMOVE_FEATURE";
export const FEATURE_SOURCE_DATA_REMOVE_FEATURES =
	"MAPSIGHT_FEATURE_SOURCE_DATA_REMOVE_FEATURES";
export const FEATURE_SOURCE_DATA_UPDATE_FEATURES =
	"MAPSIGHT_FEATURE_SOURCE_DATA_UPDATE_FEATURES";
export const FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES =
	"MAPSIGHT_FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES";
export const FEATURE_SOURCE_ERROR = "MAPSIGHT_FEATURE_SOURCE_ERROR";

export const LOAD_FEATURE_SOURCE = "MAPSIGHT_LOAD_FEATURE_SOURCE";
export const LOAD_FEATURE_SOURCE_SUCCESS =
	"MAPSIGHT_LOAD_FEATURE_SOURCE_SUCCESS";
export const LOAD_FEATURE_SOURCE_ERROR = "MAPSIGHT_LOAD_FEATURE_SOURCE_ERROR";
export const LOAD_FEATURE_SOURCE_CANCELLED =
	"MAPSIGHT_LOAD_FEATURE_SOURCE_CANCELLED";
export const EVICT_FEATURE_SOURCE_DATA = "MAPSIGHT_EVICT_FEATURE_SOURCE_DATA";
export const PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD =
	"MAPSIGHT_PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD";

export const USE_CACHE_ONLY = "only";
export const USE_CACHE_NO = false;
export const USE_CACHE_YES = true;

type SharedLoadOptions = {
	forceRefresh?: boolean;
	useCache?:
		typeof USE_CACHE_YES | typeof USE_CACHE_NO | typeof USE_CACHE_ONLY;
	signal?: AbortSignal;
};

export type LoadOptions =
	SharedLoadOptions | (LocalStateLoaderOptions & SharedLoadOptions);

type FeatureSourceMutationOptions = unknown;

export const undo = (controllerName: string, id: string) =>
	withPath(
		{
			type: FEATURE_SOURCE_DATA_UNDO,
			id: id,
		},
		[controllerName],
	);

export const redo = (controllerName: string, id: string) =>
	withPath(
		{
			type: FEATURE_SOURCE_DATA_REDO,
			id: id,
		},
		[controllerName],
	);

/** Pass {replacePrevious: true} to replace the entire collection in one local edit. */
export const addFeature = (
	controllerName: string,
	sourceId: string,
	feature: Feature,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_ADD_FEATURE,
				id: sourceId,
				feature: feature,
				options: options,
			},
			[controllerName],
		),
	);

export const updateFeature = (
	controllerName: string,
	sourceId: string,
	featureId: FeatureId,
	feature: Feature,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_UPDATE_FEATURE,
				id: sourceId,
				featureId: featureId,
				feature: feature,
				options: options,
			},
			[controllerName],
		),
	);

export const updateFeatureProperty = (
	controllerName: string,
	sourceId: string,
	featureId: FeatureId,
	propertyId: string,
	value: unknown,
	options: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_UPDATE_FEATURE_PROPERTY,
				id: sourceId,
				featureId: featureId,
				propertyId: propertyId,
				value: value,
				options: options,
			},
			[controllerName],
		),
	);

export const updateFeatures = (
	controllerName: string,
	id: string,
	features: Array<Feature>,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_UPDATE_FEATURES,
				id: id,
				features: features,
				options: options,
			},
			[controllerName],
		),
	);

export const updateFeatureGeometry = (
	controllerName: string,
	id: string,
	featureId: FeatureId,
	geometry: Geometry,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_UPDATE_FEATURE_GEOMETRY,
				id: id,
				featureId: featureId,
				geometry: geometry,
				options: options,
			},
			[controllerName],
		),
	);

export const addFeatures = (
	controllerName: string,
	id: string,
	features: Array<Feature>,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_ADD_FEATURES,
				id: id,
				features: features,
				options: options,
			},
			[controllerName],
		),
	);

export const removeFeature = (
	controllerName: string,
	id: string,
	featureId: string,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_REMOVE_FEATURE,
				id: id,
				featureId: featureId,
				options: options,
			},
			[controllerName],
		),
	);

export const removeFeatures = (
	controllerName: string,
	id: string,
	featureIds: Array<FeatureId>,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_REMOVE_FEATURES,
				id: id,
				featureIds: featureIds,
				options: options,
			},
			[controllerName],
		),
	);

export const removeAllFeatures = (
	controllerName: string,
	id: string,
	options?: FeatureSourceMutationOptions,
) =>
	controlled(
		withPath(
			{
				type: FEATURE_SOURCE_DATA_REMOVE_ALL_FEATURES,
				id: id,
				options: options,
			},
			[controllerName],
		),
	);

export const setData = (controllerName: string, id: string, data: unknown) =>
	withPath(
		{
			type: FEATURE_SOURCE_DATA,
			id: id,
			data: data,
		},
		[controllerName],
	);

export const setError = (controllerName: string, id: string, error: unknown) =>
	withPath(
		{
			type: FEATURE_SOURCE_ERROR,
			id: id,
			error: error,
		},
		[controllerName],
	);

/**
 * Remove a feature source from the state at runtime, deleting its key together
 * with its data, load state and history.
 *
 * - A load that is still in flight is ignored when it completes and does not
 *   recreate the source. A refreshing source stops refreshing.
 * - Combined sources that list the removed source simply skip it.
 * - Layers bound to the source are not removed (use `removeLayer` for that);
 *   they keep the features they already show until they are removed or rebound.
 * - Feature selections are not touched.
 *
 * Unknown ids are ignored. So are all later source actions for an id that is
 * not in the state: a source has to be created through configuration before it
 * is written to.
 *
 * A list that is bound to the removed source (`list.featureSource`) shows its
 * empty state. Point it at another source, and remove the id from the
 * `featureSourceNames` of combined sources, to keep the state tidy.
 */
export const removeFeatureSource = (controllerName: string, id: string) =>
	removeKey([controllerName, id]);

export const pauseRefreshUntilNextLoad = (controllerName: string, id: string) =>
	withPath(
		{
			type: PAUSE_FEATURE_SOURCE_REFRESH_UNTIL_NEXT_LOAD,
			id: id,
		},
		[controllerName],
	);

/**
 * Demote a feature source's loaded GeoJSON payload and derived indexes out of
 * Redux while keeping the source configuration intact for transparent reload.
 *
 * By default, sources that are currently loading or hold unsaved local edits
 * are ignored by the reducer; pass `{force: true}` to override local-edit
 * protection.
 */
export const evictFeatureSourceData = (
	controllerName: string,
	id: string,
	options?: {force?: boolean},
) =>
	withPath(
		{
			type: EVICT_FEATURE_SOURCE_DATA,
			id: id,
			...(options?.force ? {force: true} : {}),
		},
		[controllerName],
	);

export const loadCancelled = (
	controllerName: string,
	id: string,
	requestId?: number,
) =>
	async(
		withPath(
			{
				type: LOAD_FEATURE_SOURCE_CANCELLED,
				id: id,
				...(requestId === undefined ? {} : {requestId}),
			},
			[controllerName],
		),
	);

/**
 * `loadedAt` says when the data was fetched, `null` if that is not known. It
 * defaults to now.
 */
export const loadSuccess = (
	controllerName: string,
	id: string,
	data: unknown,
	requestId?: number,
	loadedAt?: number | null,
) =>
	async(
		withPath(
			{
				type: LOAD_FEATURE_SOURCE_SUCCESS,
				id: id,
				data: data,
				...(requestId === undefined ? {} : {requestId}),
				...(loadedAt === undefined ? {} : {loadedAt}),
			},
			[controllerName],
		),
	);

export const loadFailure = (
	controllerName: string,
	id: string,
	error: unknown,
	requestId?: number,
) =>
	async(
		withPath(
			{
				type: LOAD_FEATURE_SOURCE_ERROR,
				id: id,
				error: error,
				...(requestId === undefined ? {} : {requestId}),
			},
			[controllerName],
		),
	);

// A removed/re-added source must not reuse an earlier request number. The
// sequence belongs to the store, and does not retain stores after disposal.
const requestSequences = new WeakMap<() => unknown, number>();

export const load = (
	controllerName: string,
	id: string,
	options?: LoadOptions,
) => {
	const handleLoad: ThunkAction = (dispatch, getState, extraArgument) => {
		const state = getState()[controllerName] as FeatureSourcesState;
		const currentState = state?.[id];
		if (!currentState) return Promise.resolve();
		const {isLoading} = currentState;
		if (isLoading && !options?.forceRefresh) {
			return Promise.resolve(); // already loading
		}

		if (options?.signal?.aborted) {
			return Promise.resolve();
		}

		// Failed loads must not be retried immediately. Refreshing sources retry
		// via refreshByTimer with forceRefresh; other callers may pass forceRefresh.
		if (hasFeatureSourceLoadError(currentState) && !options?.forceRefresh) {
			return Promise.resolve();
		}

		const nextRequestId = (requestSequences.get(getState) ?? 0) + 1;
		if (!Number.isSafeInteger(nextRequestId)) {
			throw new RangeError("Feature source request sequence exhausted");
		}
		requestSequences.set(getState, nextRequestId);

		dispatch(
			withPath(
				{
					type: LOAD_FEATURE_SOURCE,
					id: id,
					options: options,
					requestId: nextRequestId,
				},
				[controllerName],
			),
		);

		// The cache can hand out its data although the server fails.
		let revalidation: Promise<unknown> | undefined;
		const loading = loadWithCache(
			currentState,
			getState,
			id,
			controllerName,
			options,
			asFeatureSourceCacheExtra(extraArgument),
			(running) => {
				revalidation = running;
			},
		);
		const request = loading
			.then(
				function handleLoadResolved(data) {
					try {
						dispatch(
							loadSuccess(
								controllerName,
								id,
								data,
								nextRequestId,
								getDataLoadedAt(data, currentState),
							),
						);
					} catch (err) {
						dispatch(
							loadFailure(controllerName, id, err, nextRequestId),
						);
						throw err;
					}
				},
				function handleLoadRejected(err) {
					if (options?.signal?.aborted) {
						dispatch(
							loadCancelled(controllerName, id, nextRequestId),
						);
						return;
					}
					dispatch(
						loadFailure(controllerName, id, err, nextRequestId),
					);
					throw err;
				},
			)
			.catch(function handleLoadException(error) {
				if (error !== noop.NO_DATA && !options?.signal?.aborted) {
					console.warn(
						`[mapsight] The feature source "${id}" could not be loaded:`,
						error,
					);
				}
			});

		if (typeof window !== "undefined" && isRefreshing(currentState)) {
			getRefreshSchedule(getState).add({
				controllerName,
				sourceId: id,
				source: currentState,
				request: loading
					.then(() => revalidation)
					.then(
						() => undefined,
						(error: unknown) =>
							getFailedRequest(currentState, error),
					),
				refresh: function handleRefreshDue() {
					const sourceState = (
						getState()[controllerName] as FeatureSourcesState
					)[id];
					if (
						sourceState?.doRefresh &&
						!sourceState.refreshPaused &&
						sourceState.requestId === nextRequestId
					) {
						// The interval is measured from the start of the last request,
						// so it has passed. Comparing with `lastUpdate`, the end of that
						// request, would call the data fresh and skip the fetch.
						dispatch(
							load(controllerName, id, {forceRefresh: true}),
						);
					}
				},
			});
		}

		return request;
	};

	return async(handleLoad);
};

/**
 * Stops the refresh timers of all sources in this store, for example while its
 * map is unmounted. Running requests finish. Sources can still be loaded, but
 * they refresh again only after `resumeRefresh()`.
 */
export const suspendRefresh = () => ({
	type: SUSPEND_FEATURE_SOURCE_REFRESH,
});

/**
 * Restarts the refresh timers that `suspendRefresh()` stopped. Sources whose
 * interval has passed in the meantime refresh right away.
 */
export const resumeRefresh = () => ({
	type: RESUME_FEATURE_SOURCE_REFRESH,
});

export function setDataOrError(
	controllerName: string,
	id: string,
	{data, error}: {data?: unknown; error?: unknown},
) {
	if (error) {
		return setError(controllerName, id, error);
	}

	return setData(controllerName, id, data);
}

/**
 * What a failed load means for the next one. Only a request that reached the
 * server counts: neither a source that asks no server, nor a device without a
 * connection, which should catch up as soon as it is online again.
 */
function getFailedRequest(
	source: FeatureSourceState,
	error: unknown,
): FailedRequest | undefined {
	if (
		source.type !== "xhr-json" ||
		(error instanceof Error && error.message === ERROR_COLD_CACHE) ||
		isDeviceOffline()
	) {
		return undefined;
	}
	return {
		retryAfterMs:
			error instanceof xhrJson.XhrJsonHttpError
				? error.retryAfterMs
				: undefined,
	};
}

/** When `data` was fetched. Data that is only used again keeps its time. */
function getDataLoadedAt(
	data: FeatureSourceData | undefined,
	source: FeatureSourceState,
): number | null {
	const isReused = !!data && data === source.data;
	return (
		getLoadTime(data) ?? (isReused ? (source.loadedAt ?? null) : Date.now())
	);
}

function isFeatureSourceCacheDebugEnabled() {
	return (
		typeof process !== "undefined" &&
		process.env?.MAPSIGHT_FEATURE_SOURCE_CACHE_DEBUG === "1"
	);
}

function isFeatureSourceCache(value: unknown): value is FeatureSourceCache {
	if (!value || typeof value !== "object") {
		return false;
	}
	const cache = value as FeatureSourceCache;
	return (
		typeof cache.get === "function" &&
		typeof cache.put === "function" &&
		typeof cache.delete === "function" &&
		typeof cache.estimateTotalBytes === "function" &&
		typeof cache.evictLRU === "function"
	);
}

function asFeatureSourceCacheExtra(
	extraArgument: unknown,
): FeatureSourceCacheExtra | undefined {
	if (!extraArgument || typeof extraArgument !== "object") {
		return undefined;
	}
	const extra = extraArgument as FeatureSourceCacheExtra;
	if (
		extra.featureSourceCache !== undefined &&
		!isFeatureSourceCache(extra.featureSourceCache)
	) {
		return {...extra, featureSourceCache: undefined};
	}
	return extra;
}

function shouldUseDocumentCache(state: FeatureSourceState): boolean {
	return state.type === "xhr-json" && typeof state.url === "string";
}

function isSharedDocumentCache(extra?: FeatureSourceCacheExtra): boolean {
	if (extra?.sharedCache !== undefined) {
		return extra.sharedCache;
	}
	return typeof window === "undefined";
}

function documentCacheKey(
	url: string,
	id: string,
	controllerName: string,
	extra?: FeatureSourceCacheExtra,
): string {
	return buildCacheKey({
		controllerName,
		featureSourceId: id,
		url,
		appVersion: extra?.featureSourceRevision,
	});
}

async function loadFromLoader(
	state: FeatureSourceState,
	getState: () => unknown,
	id: string,
	controllerName: string,
	loaderOptions: object,
): Promise<FeatureSourceData | undefined> {
	return getLoader(state.type).load(
		state,
		{...loaderOptions, controllerName},
		id,
		getState,
	);
}

async function putDocumentCacheEntry(
	extra: FeatureSourceCacheExtra,
	key: string,
	data: FeatureSourceData,
	meta: {
		etag?: string;
		lastModified?: string;
		cacheControl?: string;
		expires?: string;
		age?: string;
		date?: string;
		ageSec?: number;
		fetchedAt?: number;
		bytes?: number;
	},
	generation?: CacheWriteGeneration,
	url?: string,
) {
	const cache = extra.featureSourceCache;
	if (!cache) {
		return;
	}
	await withDocumentCacheWrite(cache, async () => {
		if (
			generation &&
			url &&
			!isCacheWriteGenerationCurrent(cache, url, generation)
		) {
			return;
		}
		try {
			if (
				!shouldPersistDocumentCache({
					cacheControl: meta.cacheControl,
					expires: meta.expires,
					fetchedAt: meta.fetchedAt,
					date: meta.date,
					ageSec: meta.ageSec,
					shared: isSharedDocumentCache(extra),
					ttl: extra.featureSourceCacheTtl,
				})
			) {
				await cache.delete(key);
				return;
			}
			await cache.put(key, {
				data,
				fetchedAt: meta.fetchedAt ?? Date.now(),
				ageSec:
					meta.ageSec ??
					correctedInitialAgeSec({
						ageHeader: meta.age,
						dateHeader: meta.date,
					}),
				date: meta.date,
				bytes:
					meta.bytes && meta.bytes > 0
						? meta.bytes
						: estimateFeatureSourceBytes(data),
				etag: meta.etag,
				lastModified: meta.lastModified,
				cacheControl: meta.cacheControl,
				expires: meta.expires,
			});
		} catch {
			// Optional adapter: a failed put/delete must not fail the load.
		}
	});
}

async function revalidateDocumentCache(
	extra: FeatureSourceCacheExtra,
	key: string,
	entry: FeatureSourceCacheEntry | null,
	forceRefresh: boolean,
	url: string,
	generation?: CacheWriteGeneration,
	signal?: AbortSignal,
): Promise<{
	data: FeatureSourceData | undefined;
	share: boolean;
}> {
	const cache = extra.featureSourceCache;
	const writeGeneration =
		generation ??
		(cache ? captureCacheWriteGeneration(cache, url) : undefined);
	const result = await xhrJson.fetchXhrJson(url, {
		ifNoneMatch: forceRefresh ? undefined : entry?.etag,
		ifModifiedSince: forceRefresh ? undefined : entry?.lastModified,
		...(signal ? {signal} : {}),
	});
	const cacheControl =
		result.notModified && entry
			? (result.cacheControl ?? entry.cacheControl)
			: result.cacheControl;
	const share = isShareableCachedResponse({
		cacheControl,
		shared: isSharedDocumentCache(extra),
	});

	if (result.notModified && entry) {
		await putDocumentCacheEntry(
			extra,
			key,
			entry.data,
			{
				etag: result.etag ?? entry.etag,
				lastModified: result.lastModified ?? entry.lastModified,
				cacheControl: result.cacheControl ?? entry.cacheControl,
				expires: result.expires ?? entry.expires,
				age: result.age,
				date: result.date,
				ageSec: result.ageSec,
				fetchedAt: result.fetchedAt,
				bytes: entry.bytes,
			},
			writeGeneration,
			url,
		);
		rememberLoadTime(entry.data, result.fetchedAt);
		return {data: entry.data, share};
	}

	if (!result.data) {
		return {data: entry?.data, share};
	}

	await putDocumentCacheEntry(
		extra,
		key,
		result.data,
		result,
		writeGeneration,
		url,
	);
	return {data: result.data, share};
}

function documentCacheFlight(
	cache: FeatureSourceCache,
	key: string,
	load: (flightSignal?: AbortSignal) => Promise<{
		data: FeatureSourceData | undefined;
		share: boolean;
	}>,
	shared: boolean,
	ttl?: FeatureSourceCacheExtra["featureSourceCacheTtl"],
	signal?: AbortSignal,
): Promise<FeatureSourceData | undefined> {
	return singleFlightIfShareable(
		cache,
		key,
		async (flightSignal) => {
			const result = await load(flightSignal);
			return {value: result.data, share: result.share};
		},
		shared,
		ttl,
		signal ? {signal} : undefined,
	);
}

async function readDocumentCacheEntry(
	cache: FeatureSourceCache,
	key: string,
	extra: FeatureSourceCacheExtra,
): Promise<FeatureSourceCacheEntry | null> {
	try {
		const entry = await cache.get(key);
		if (!entry) {
			return null;
		}
		if (
			!canServeDocumentCacheEntry({
				cacheControl: entry.cacheControl,
				shared: isSharedDocumentCache(extra),
			})
		) {
			return null;
		}
		rememberLoadTime(entry.data, entry.fetchedAt);
		return entry;
	} catch {
		return null;
	}
}

function documentEntryFreshness(
	entry: FeatureSourceCacheEntry,
	extra: FeatureSourceCacheExtra,
) {
	return {
		fetchedAt: entry.fetchedAt,
		ageSec: entry.ageSec,
		date: entry.date,
		cacheControl: entry.cacheControl,
		expires: entry.expires,
		shared: isSharedDocumentCache(extra),
		ttl: extra.featureSourceCacheTtl,
	};
}

function keepCurrentGenerationEntry(
	entry: FeatureSourceCacheEntry | null,
	cache: FeatureSourceCache,
	url: string,
	generation: CacheWriteGeneration,
): FeatureSourceCacheEntry | null {
	if (!entry || !isCacheWriteGenerationCurrent(cache, url, generation)) {
		return null;
	}
	return entry;
}

async function snapshotDocumentCache(
	cache: FeatureSourceCache,
	key: string,
	extra: FeatureSourceCacheExtra,
	url: string,
	skipRead: boolean,
): Promise<{
	entry: FeatureSourceCacheEntry | null;
	writeGeneration: CacheWriteGeneration;
}> {
	const readGeneration = captureCacheWriteGeneration(cache, url);
	const entry = skipRead
		? null
		: keepCurrentGenerationEntry(
				await readDocumentCacheEntry(cache, key, extra),
				cache,
				url,
				readGeneration,
			);
	return {
		entry,
		writeGeneration: entry
			? readGeneration
			: captureCacheWriteGeneration(cache, url),
	};
}

function revalidateDocumentFlight(
	cache: FeatureSourceCache,
	extra: FeatureSourceCacheExtra,
	key: string,
	entry: FeatureSourceCacheEntry | null,
	url: string,
	generation: CacheWriteGeneration,
	forceRefresh = false,
	signal?: AbortSignal,
): Promise<FeatureSourceData | undefined> {
	return documentCacheFlight(
		cache,
		key,
		(flightSignal) =>
			revalidateDocumentCache(
				extra,
				key,
				entry,
				forceRefresh,
				url,
				generation,
				flightSignal,
			),
		isSharedDocumentCache(extra),
		extra.featureSourceCacheTtl,
		signal,
	);
}

async function serveCachedDocument(
	cache: FeatureSourceCache,
	extra: FeatureSourceCacheExtra,
	key: string,
	entry: FeatureSourceCacheEntry,
	url: string,
	writeGeneration: CacheWriteGeneration,
	onRevalidate: (revalidation: Promise<unknown>) => void,
	signal?: AbortSignal,
): Promise<FeatureSourceData | undefined> {
	const freshness = documentEntryFreshness(entry, extra);
	const decision = evaluateFreshness(freshness);
	if (isFeatureSourceCacheDebugEnabled()) {
		console.info("[mapsight-feature-source-cache]", decision, key);
	}
	if (decision === "fresh") {
		return entry.data;
	}
	const revalidation = revalidateDocumentFlight(
		cache,
		extra,
		key,
		entry,
		url,
		writeGeneration,
		false,
		decision === "stale-while-revalidate" ? undefined : signal,
	);
	onRevalidate(revalidation);
	if (decision === "stale-while-revalidate") {
		revalidation.catch(() => undefined);
		return entry.data;
	}
	try {
		return await revalidation;
	} catch (error) {
		if (
			xhrJson.allowsStaleIfErrorForFailure(error) &&
			allowsStaleOnError(freshness)
		) {
			return entry.data;
		}
		throw error;
	}
}

async function forceRefreshDocumentCache(
	cache: FeatureSourceCache,
	extra: FeatureSourceCacheExtra,
	key: string,
	url: string,
	signal?: AbortSignal,
): Promise<FeatureSourceData | undefined> {
	let pending: Promise<FeatureSourceData | undefined>;
	await withDocumentCacheWrite(cache, () => {
		bumpDocumentCacheGeneration(cache, [url]);
		pending = revalidateDocumentFlight(
			cache,
			extra,
			key,
			null,
			url,
			captureCacheWriteGeneration(cache, url),
			true,
			signal,
		);
		return Promise.resolve();
	});
	return pending!;
}

function missDocumentCache(
	cache: FeatureSourceCache,
	extra: FeatureSourceCacheExtra,
	key: string,
	url: string,
	signal?: AbortSignal,
): Promise<FeatureSourceData | undefined> {
	return documentCacheFlight(
		cache,
		key,
		async (flightSignal) => {
			const {entry, writeGeneration} = await snapshotDocumentCache(
				cache,
				key,
				extra,
				url,
				false,
			);
			if (!entry) {
				return revalidateDocumentCache(
					extra,
					key,
					null,
					false,
					url,
					writeGeneration,
					flightSignal,
				);
			}
			const decision = evaluateFreshness(
				documentEntryFreshness(entry, extra),
			);
			if (decision === "fresh" || decision === "stale-while-revalidate") {
				return {
					data: entry.data,
					share: isShareableCachedResponse({
						cacheControl: entry.cacheControl,
						shared: isSharedDocumentCache(extra),
					}),
				};
			}
			return revalidateDocumentCache(
				extra,
				key,
				entry,
				false,
				url,
				writeGeneration,
				flightSignal,
			);
		},
		isSharedDocumentCache(extra),
		extra.featureSourceCacheTtl,
		signal,
	);
}

async function loadFromReduxOrLoader(
	state: FeatureSourceState,
	getState: () => unknown,
	id: string,
	controllerName: string,
	forceRefresh: boolean,
	useCache: SharedLoadOptions["useCache"],
	loaderOptions: object,
	extra?: FeatureSourceCacheExtra,
): Promise<FeatureSourceData | undefined> {
	const cache = extra?.featureSourceCache;
	if (useCache !== USE_CACHE_NO && !forceRefresh && state.data) {
		return state.data;
	}

	if (useCache === USE_CACHE_ONLY) {
		await Promise.resolve();
		throw new Error(ERROR_COLD_CACHE);
	}

	const bypassUrl =
		useCache === USE_CACHE_NO && shouldUseDocumentCache(state) && state.url
			? xhrJson.resolveXhrJsonUrl(state.url)
			: undefined;
	const data = await loadFromLoader(
		bypassUrl ? {...state, url: bypassUrl} : state,
		getState,
		id,
		controllerName,
		loaderOptions,
	);
	if (useCache === USE_CACHE_NO && cache && extra && bypassUrl) {
		const key = documentCacheKey(bypassUrl, id, controllerName, extra);
		await withDocumentCacheWrite(cache, async () => {
			bumpDocumentCacheGeneration(cache, [bypassUrl]);
			try {
				await cache.delete(key);
			} catch {
				// Optional adapter: the origin document still returns.
			}
		});
	}
	return data;
}

async function loadWithCache(
	state: FeatureSourceState,
	getState: () => unknown,
	id: string,
	controllerName: string,
	options: LoadOptions = {},
	extra?: FeatureSourceCacheExtra,
	onRevalidate: (revalidation: Promise<unknown>) => void = () => undefined,
) {
	const {
		forceRefresh = false,
		useCache = USE_CACHE_YES,
		signal,
		...loaderOptions
	} = options;

	const cache = extra?.featureSourceCache;
	const fallback = () =>
		loadFromReduxOrLoader(
			state,
			getState,
			id,
			controllerName,
			forceRefresh,
			useCache,
			signal ? {...loaderOptions, signal} : loaderOptions,
			extra,
		);

	if (
		useCache === USE_CACHE_NO ||
		!cache ||
		!extra ||
		!state.url ||
		!shouldUseDocumentCache(state)
	) {
		return fallback();
	}

	const url = xhrJson.resolveXhrJsonUrl(state.url);
	const key = documentCacheKey(url, id, controllerName, extra);
	const {entry, writeGeneration} = await snapshotDocumentCache(
		cache,
		key,
		extra,
		url,
		forceRefresh,
	);

	if (entry && useCache === USE_CACHE_ONLY) {
		return entry.data;
	}
	if (entry && !forceRefresh) {
		return serveCachedDocument(
			cache,
			extra,
			key,
			entry,
			url,
			writeGeneration,
			onRevalidate,
			signal,
		);
	}
	if (useCache === USE_CACHE_ONLY) {
		return fallback();
	}
	return forceRefresh
		? forceRefreshDocumentCache(cache, extra, key, url, signal)
		: missDocumentCache(cache, extra, key, url, signal);
}
