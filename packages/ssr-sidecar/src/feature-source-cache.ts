/**
 * Opt-in bounded in-process Map cache for SSR feature-source HTTP fetches.
 *
 * Designed for zero-dependency use inside `@mapsight/ssr-sidecar`:
 * - Bounded by `maxEntries` with O(1) Map-order LRU eviction and `maxEntryBytes` cap.
 * - Honors `ttlMs` (clamped by origin `Cache-Control` `s-maxage`/`max-age`/`Expires`).
 * - Bypasses on non-GET, conditional caller headers (`If-None-Match`, `If-Modified-Since`,
 *   `If-Match`, `If-Unmodified-Since`, `If-Range`), auth/cookie/range headers, and
 *   caller cache-bypass directives (`no-cache`, `no-store`, `max-age=0`, `reload`).
 * - Refuses to store or share `no-store`, `private`, `Set-Cookie`, `Vary: *|Cookie|Authorization`,
 *   non-200, or non-JSON/GeoJSON responses.
 * - Uses single-flight coalescing with per-waiter AbortSignal isolation and generation-tracked
 *   purge protection so pre-purge flights cannot repopulate stale data after `purge()`.
 */

export type FeatureSourceFetchCacheOptions = {
	/** Maximum entries kept in memory (LRU eviction). Default when enabled: 128. */
	maxEntries?: number;
	/** Default and maximum freshness TTL in milliseconds. Default: 300_000 (5 min). */
	ttlMs?: number;
	/** Maximum response body size in bytes eligible for caching. Default: 10 MiB. */
	maxEntryBytes?: number;
	/** Optional URL filter. When provided, returning `false` bypasses the cache. */
	shouldCacheUrl?: (url: URL) => boolean;
	/** Clock override for deterministic tests. Default: `Date.now`. */
	now?: () => number;
};

export type FeatureSourceFetchCacheStats = {
	entries: number;
	maxEntries: number;
	totalBytes: number;
	hits: number;
	revalidated: number;
	misses: number;
	bypasses: number;
	evictions: number;
};

export type FeatureSourceFetchCache = {
	fetch: (
		innerFetch: typeof fetch,
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1],
	) => Promise<Response>;
	purge: (
		urls?: readonly string[],
		httpOrigins?: readonly string[],
	) => string[];
	keys: () => string[];
	stats: () => FeatureSourceFetchCacheStats;
};

const defaultMaxEntries = 128;
const maxAllowedEntries = 10_000;
const defaultTtlMs = 5 * 60 * 1000;
const maxAllowedTtlMs = 24 * 60 * 60 * 1000;
const defaultMaxEntryBytes = 10 * 1024 * 1024;
const maxAllowedEntryBytes = 100 * 1024 * 1024;

type CacheControlDirectives = {
	maxAgeSec?: number;
	sMaxAgeSec?: number;
	noCache: boolean;
	noStore: boolean;
	isPrivate: boolean;
	mustRevalidate: boolean;
	proxyRevalidate: boolean;
};

type CachedEntry = {
	key: string;
	status: number;
	statusText: string;
	headers: Array<[string, string]>;
	body: Uint8Array;
	bytes: number;
	etag?: string;
	lastModified?: string;
	fetchedAt: number;
	expiresAt: number;
	mustRevalidate: boolean;
};

type GenerationSnapshot = {
	global: number;
	url: number;
};

type FlightOutcome =
	| {shareable: true; entry: CachedEntry}
	| {shareable: false; leaderResponse: Response};

type ActiveFlight = {
	controller: AbortController;
	activeWaiters: number;
	settled: boolean;
	leaderAborted: boolean;
	promise: Promise<FlightOutcome>;
};

const bypassRequestHeaders = [
	"if-none-match",
	"if-modified-since",
	"if-match",
	"if-unmodified-since",
	"if-range",
	"authorization",
	"cookie",
	"range",
] as const;

const hopByHopHeaders = new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
	"content-encoding",
]);

function parseIntegerBound(
	value: number | string | undefined,
	envName: string,
	defaultValue: number,
	minValue: number,
	maxValue: number,
): number {
	const text = String(value ?? "").trim();
	if (text === "") {
		return defaultValue;
	}
	const parsed = /^\d+$/.test(text) ? Number(text) : Number.NaN;
	if (
		!Number.isSafeInteger(parsed) ||
		parsed < minValue ||
		parsed > maxValue
	) {
		throw new Error(
			`Invalid ${envName} "${text}": expected an integer between ${minValue} and ${maxValue}`,
		);
	}
	return parsed;
}

export function parseFeatureCacheMaxEntries(
	value: number | string | undefined,
): number {
	return parseIntegerBound(
		value,
		"MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES",
		0,
		0,
		maxAllowedEntries,
	);
}

export function parseFeatureCacheTtlMs(
	value: number | string | undefined,
): number {
	return parseIntegerBound(
		value,
		"MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS",
		defaultTtlMs,
		1,
		maxAllowedTtlMs,
	);
}

export function parseFeatureCacheMaxEntryBytes(
	value: number | string | undefined,
): number {
	return parseIntegerBound(
		value,
		"MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES",
		defaultMaxEntryBytes,
		1,
		maxAllowedEntryBytes,
	);
}

/**
 * Opt-in environment configuration. Disabled (`undefined`) unless
 * `MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES` is a positive integer.
 */
export function featureCacheOptionsFromEnv(
	env: NodeJS.ProcessEnv = process.env,
): FeatureSourceFetchCacheOptions | undefined {
	const maxEntries = parseFeatureCacheMaxEntries(
		env.MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES,
	);
	const ttlMs = parseFeatureCacheTtlMs(env.MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS);
	const maxEntryBytes = parseFeatureCacheMaxEntryBytes(
		env.MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES,
	);
	if (maxEntries === 0) {
		return undefined;
	}
	return {maxEntries, ttlMs, maxEntryBytes};
}

function parseDeltaSeconds(value: string | undefined): number | undefined {
	if (value === undefined || !/^\d+$/.test(value)) {
		return undefined;
	}
	const parsed = Number.parseInt(value, 10);
	return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseCacheControl(
	header: string | null | undefined,
): CacheControlDirectives {
	const directives: CacheControlDirectives = {
		noCache: false,
		noStore: false,
		isPrivate: false,
		mustRevalidate: false,
		proxyRevalidate: false,
	};
	if (!header) {
		return directives;
	}
	for (const part of header.split(",")) {
		const trimmed = part.trim();
		if (trimmed === "") {
			continue;
		}
		const eq = trimmed.indexOf("=");
		const name = (eq === -1 ? trimmed : trimmed.slice(0, eq))
			.trim()
			.toLowerCase();
		const raw = eq === -1 ? undefined : trimmed.slice(eq + 1).trim();
		const value = raw?.replace(/^"(.*)"$/, "$1");
		switch (name) {
			case "max-age":
				directives.maxAgeSec ??= parseDeltaSeconds(value) ?? 0;
				break;
			case "s-maxage":
				directives.sMaxAgeSec ??= parseDeltaSeconds(value) ?? 0;
				break;
			case "no-cache":
				directives.noCache = true;
				break;
			case "no-store":
				directives.noStore = true;
				break;
			case "private":
				directives.isPrivate = true;
				break;
			case "must-revalidate":
				directives.mustRevalidate = true;
				break;
			case "proxy-revalidate":
				directives.proxyRevalidate = true;
				break;
			default:
				break;
		}
	}
	return directives;
}

function effectiveCacheControl(headers: Headers): CacheControlDirectives {
	const cc = headers.get("cache-control");
	if (cc !== null) {
		return parseCacheControl(cc);
	}
	const pragma = headers.get("pragma");
	if (pragma && /(?:^|,)\s*no-cache\s*(?:,|$)/i.test(pragma)) {
		return parseCacheControl("no-cache");
	}
	return parseCacheControl(undefined);
}

function hasUnshareableVary(headers: Headers): boolean {
	const vary = headers.get("vary");
	if (!vary) {
		return false;
	}
	for (const part of vary.split(",")) {
		const token = part.trim().toLowerCase();
		if (token === "*" || token === "authorization" || token === "cookie") {
			return true;
		}
	}
	return false;
}

function isCacheableContentType(headers: Headers, url: URL): boolean {
	const raw = headers.get("content-type");
	const mediaType = raw
		? (raw.split(";", 1)[0]?.trim().toLowerCase() ?? "")
		: "";
	if (
		mediaType === "application/json" ||
		mediaType === "application/geo+json" ||
		mediaType === "application/vnd.geo+json" ||
		mediaType.endsWith("+json")
	) {
		return true;
	}
	if (
		url.pathname.toLowerCase().endsWith(".geojson") &&
		mediaType !== "text/html" &&
		!mediaType.startsWith("image/") &&
		!mediaType.endsWith("+xml") &&
		mediaType !== "text/xml" &&
		mediaType !== "application/xml"
	) {
		return true;
	}
	return false;
}

function parseAgeSec(headers: Headers, responseTime: number): number {
	const ageHeader = headers.get("age");
	const firstAge = ageHeader?.split(",", 1)[0]?.trim();
	const parsedAge = parseDeltaSeconds(firstAge) ?? 0;
	const dateHeader = headers.get("date");
	if (!dateHeader) {
		return parsedAge;
	}
	const dateMs = Date.parse(dateHeader);
	if (!Number.isFinite(dateMs)) {
		return parsedAge;
	}
	const apparentAge = Math.max(0, Math.floor((responseTime - dateMs) / 1000));
	return Math.max(apparentAge, parsedAge);
}

function computeFreshness(
	headers: Headers,
	fetchedAt: number,
	ttlMs: number,
): {
	unshareable: boolean;
	mustRevalidate: boolean;
	expiresAt: number;
	hasValidator: boolean;
} {
	const directives = effectiveCacheControl(headers);
	const unshareable =
		directives.noStore ||
		directives.isPrivate ||
		headers.has("set-cookie") ||
		hasUnshareableVary(headers);
	const hasValidator =
		Boolean(headers.get("etag")?.trim()) ||
		Boolean(headers.get("last-modified")?.trim());
	if (unshareable) {
		return {
			unshareable: true,
			mustRevalidate: true,
			expiresAt: fetchedAt,
			hasValidator,
		};
	}
	if (directives.noCache) {
		return {
			unshareable: false,
			mustRevalidate: true,
			expiresAt: fetchedAt,
			hasValidator,
		};
	}

	let originLifetimeMs: number | undefined;
	if (directives.sMaxAgeSec !== undefined) {
		originLifetimeMs = directives.sMaxAgeSec * 1000;
	} else if (directives.maxAgeSec !== undefined) {
		originLifetimeMs = directives.maxAgeSec * 1000;
	} else {
		const expiresHeader = headers.get("expires");
		if (expiresHeader) {
			const expiresAtMs = Date.parse(expiresHeader);
			const dateHeader = headers.get("date");
			const baseMs = dateHeader ? Date.parse(dateHeader) : fetchedAt;
			if (Number.isFinite(expiresAtMs) && Number.isFinite(baseMs)) {
				originLifetimeMs = Math.max(0, expiresAtMs - baseMs);
			} else {
				originLifetimeMs = 0;
			}
		}
	}

	const ageMs = parseAgeSec(headers, fetchedAt) * 1000;
	const rawLifetimeMs =
		originLifetimeMs === undefined
			? ttlMs
			: Math.min(originLifetimeMs, ttlMs);
	const remainingMs = rawLifetimeMs - ageMs;
	if (remainingMs <= 0) {
		return {
			unshareable: false,
			mustRevalidate: true,
			expiresAt: fetchedAt,
			hasValidator,
		};
	}
	return {
		unshareable: false,
		mustRevalidate: false,
		expiresAt: fetchedAt + remainingMs,
		hasValidator,
	};
}

function serializeHeaders(
	headers: Headers,
	bodyBytes: number,
): Array<[string, string]> {
	const out: Array<[string, string]> = [];
	headers.forEach((value, name) => {
		const lower = name.toLowerCase();
		if (
			hopByHopHeaders.has(lower) ||
			lower === "set-cookie" ||
			lower === "content-length"
		) {
			return;
		}
		out.push([name, value]);
	});
	out.push(["content-length", String(bodyBytes)]);
	return out;
}

function merge304Headers(
	existingHeaders: Array<[string, string]>,
	notModifiedHeaders: Headers,
	bodyBytes: number,
): Array<[string, string]> {
	const merged = new Headers(existingHeaders);
	notModifiedHeaders.forEach((value, name) => {
		const lower = name.toLowerCase();
		if (
			hopByHopHeaders.has(lower) ||
			lower === "set-cookie" ||
			lower === "content-length"
		) {
			return;
		}
		merged.set(name, value);
	});
	return serializeHeaders(merged, bodyBytes);
}

function buildResponseFromEntry(entry: CachedEntry): Response {
	return new Response(new Uint8Array(entry.body), {
		status: entry.status,
		statusText: entry.statusText,
		headers: new Headers(entry.headers),
	});
}

function createAbortError(reason?: unknown): Error {
	if (reason instanceof Error) {
		return reason;
	}
	return new DOMException(
		typeof reason === "string" && reason !== ""
			? reason
			: "The operation was aborted.",
		"AbortError",
	);
}

function canonicalCacheKey(url: URL): string {
	const normalized = new URL(url.href);
	normalized.hash = "";
	return normalized.href;
}

function normalizePurgeTargets(
	urls: readonly string[],
	httpOrigins?: readonly string[],
): string[] {
	const originSet = new Set(
		(httpOrigins ?? []).map((host) => host.trim().toLowerCase()),
	);
	const targets = new Set<string>();
	for (const raw of urls) {
		const trimmed = raw.trim();
		if (trimmed === "") {
			continue;
		}
		let parsed: URL;
		try {
			parsed = new URL(trimmed);
		} catch {
			targets.add(trimmed);
			continue;
		}
		parsed.hash = "";
		targets.add(parsed.href);
		if (
			originSet.size > 0 &&
			originSet.has(parsed.hostname.toLowerCase()) &&
			(parsed.protocol === "https:" || parsed.protocol === "http:")
		) {
			const alt = new URL(parsed.href);
			alt.protocol = parsed.protocol === "https:" ? "http:" : "https:";
			targets.add(alt.href);
		}
	}
	return [...targets];
}

function extractRequestDetails(
	input: Parameters<typeof fetch>[0],
	init?: Parameters<typeof fetch>[1],
): {
	method: string;
	url: URL | null;
	headers: Headers;
	signal?: AbortSignal;
	cacheMode?: RequestCache;
	baseInit: RequestInit;
} {
	const isReq = typeof Request !== "undefined" && input instanceof Request;
	const method = (
		init?.method ?? (isReq ? input.method : "GET")
	).toUpperCase();
	const rawHref =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.href
				: isReq
					? input.url
					: "";
	let url: URL | null;
	try {
		url = new URL(rawHref);
	} catch {
		url = null;
	}
	const headers = new Headers(isReq ? input.headers : undefined);
	if (init?.headers !== undefined) {
		new Headers(init.headers).forEach((value, name) => {
			headers.set(name, value);
		});
	}
	const signal =
		init?.signal ?? (isReq ? input.signal : undefined) ?? undefined;
	const cacheMode = init?.cache ?? (isReq ? input.cache : undefined);
	const baseInit: RequestInit = {};
	if (isReq) {
		baseInit.redirect = input.redirect;
		baseInit.credentials = input.credentials;
		baseInit.mode = input.mode;
		baseInit.referrer = input.referrer;
		baseInit.referrerPolicy = input.referrerPolicy;
		baseInit.integrity = input.integrity;
	}
	if (init) {
		if (init.redirect !== undefined) baseInit.redirect = init.redirect;
		if (init.credentials !== undefined)
			baseInit.credentials = init.credentials;
		if (init.mode !== undefined) baseInit.mode = init.mode;
		if (init.referrer !== undefined) baseInit.referrer = init.referrer;
		if (init.referrerPolicy !== undefined)
			baseInit.referrerPolicy = init.referrerPolicy;
		if (init.integrity !== undefined) baseInit.integrity = init.integrity;
	}
	return {method, url, headers, signal, cacheMode, baseInit};
}

function shouldBypassRequest(
	details: ReturnType<typeof extractRequestDetails>,
	shouldCacheUrl?: (url: URL) => boolean,
): boolean {
	if (details.method !== "GET") {
		return true;
	}
	if (
		details.url === null ||
		(details.url.protocol !== "http:" && details.url.protocol !== "https:")
	) {
		return true;
	}
	if (shouldCacheUrl !== undefined && !shouldCacheUrl(details.url)) {
		return true;
	}
	if (
		details.cacheMode === "no-store" ||
		details.cacheMode === "no-cache" ||
		details.cacheMode === "reload"
	) {
		return true;
	}
	for (const header of bypassRequestHeaders) {
		if (details.headers.has(header)) {
			return true;
		}
	}
	const cc = effectiveCacheControl(details.headers);
	if (cc.noCache || cc.noStore || cc.maxAgeSec === 0) {
		return true;
	}
	return false;
}

function raceWithSignal<T>(
	promise: Promise<T>,
	signal: AbortSignal | undefined,
	onAbort: () => void,
): Promise<T> {
	if (!signal) {
		return promise;
	}
	if (signal.aborted) {
		onAbort();
		return Promise.reject(createAbortError(signal.reason));
	}
	return new Promise<T>((resolve, reject) => {
		let settled = false;
		const abortListener = () => {
			if (settled) {
				return;
			}
			settled = true;
			onAbort();
			reject(createAbortError(signal.reason));
		};
		signal.addEventListener("abort", abortListener, {once: true});
		promise.then(
			(value) => {
				if (settled) {
					return;
				}
				settled = true;
				signal.removeEventListener("abort", abortListener);
				resolve(value);
			},
			(error: unknown) => {
				if (settled) {
					return;
				}
				settled = true;
				signal.removeEventListener("abort", abortListener);
				reject(
					error instanceof Error ? error : new Error(String(error)),
				);
			},
		);
	});
}

export function createFeatureSourceFetchCache(
	options: FeatureSourceFetchCacheOptions = {},
): FeatureSourceFetchCache {
	const maxEntries =
		options.maxEntries === undefined
			? defaultMaxEntries
			: parseIntegerBound(
					options.maxEntries,
					"maxEntries",
					defaultMaxEntries,
					1,
					maxAllowedEntries,
				);
	const ttlMs =
		options.ttlMs === undefined
			? defaultTtlMs
			: parseIntegerBound(
					options.ttlMs,
					"ttlMs",
					defaultTtlMs,
					1,
					maxAllowedTtlMs,
				);
	const maxEntryBytes =
		options.maxEntryBytes === undefined
			? defaultMaxEntryBytes
			: parseIntegerBound(
					options.maxEntryBytes,
					"maxEntryBytes",
					defaultMaxEntryBytes,
					1,
					maxAllowedEntryBytes,
				);
	const shouldCacheUrl = options.shouldCacheUrl;
	const now = options.now ?? Date.now;

	const entries = new Map<string, CachedEntry>();
	const inflight = new Map<string, ActiveFlight>();
	let globalGeneration = 0;
	const urlGeneration = new Map<string, number>();

	let totalBytes = 0;
	let hits = 0;
	let revalidated = 0;
	let misses = 0;
	let bypasses = 0;
	let evictions = 0;

	function captureGeneration(key: string): GenerationSnapshot {
		return {
			global: globalGeneration,
			url: urlGeneration.get(key) ?? 0,
		};
	}

	function isGenerationCurrent(
		key: string,
		snapshot: GenerationSnapshot,
	): boolean {
		return (
			snapshot.global === globalGeneration &&
			snapshot.url === (urlGeneration.get(key) ?? 0)
		);
	}

	function deleteEntry(key: string): boolean {
		const existing = entries.get(key);
		if (!existing) {
			return false;
		}
		entries.delete(key);
		totalBytes -= existing.bytes;
		return true;
	}

	function putEntry(entry: CachedEntry): void {
		const existing = entries.get(entry.key);
		if (existing) {
			entries.delete(entry.key);
			totalBytes -= existing.bytes;
		}
		while (entries.size >= maxEntries) {
			const oldestKey = entries.keys().next().value;
			if (oldestKey === undefined) {
				break;
			}
			deleteEntry(oldestKey);
			evictions++;
		}
		entries.set(entry.key, entry);
		totalBytes += entry.bytes;
	}

	function touchEntry(entry: CachedEntry): void {
		entries.delete(entry.key);
		entries.set(entry.key, entry);
	}

	async function executeUpstream(
		innerFetch: typeof fetch,
		key: string,
		url: URL,
		details: ReturnType<typeof extractRequestDetails>,
		existing: CachedEntry | undefined,
		generation: GenerationSnapshot,
		flightSignal: AbortSignal,
	): Promise<FlightOutcome> {
		const requestHeaders = new Headers(details.headers);
		const sentConditional =
			existing !== undefined &&
			(existing.etag !== undefined ||
				existing.lastModified !== undefined);
		if (existing?.etag) {
			requestHeaders.set("if-none-match", existing.etag);
		}
		if (existing?.lastModified) {
			requestHeaders.set("if-modified-since", existing.lastModified);
		}

		const response = await innerFetch(key, {
			...details.baseInit,
			method: "GET",
			headers: requestHeaders,
			signal: flightSignal,
		});
		const fetchedAt = now();

		if (response.status === 304 && sentConditional && existing) {
			const mergedHeaders = merge304Headers(
				existing.headers,
				response.headers,
				existing.bytes,
			);
			const mergedHeaderObj = new Headers(mergedHeaders);
			const freshness = computeFreshness(
				mergedHeaderObj,
				fetchedAt,
				ttlMs,
			);
			const updated: CachedEntry = {
				...existing,
				headers: mergedHeaders,
				etag: response.headers.get("etag")?.trim() || existing.etag,
				lastModified:
					response.headers.get("last-modified")?.trim() ||
					existing.lastModified,
				fetchedAt,
				expiresAt: freshness.expiresAt,
				mustRevalidate: freshness.mustRevalidate,
			};
			if (freshness.unshareable) {
				if (isGenerationCurrent(key, generation)) {
					deleteEntry(key);
				}
				return {
					shareable: false,
					leaderResponse: buildResponseFromEntry(updated),
				};
			}
			revalidated++;
			if (
				isGenerationCurrent(key, generation) &&
				(!freshness.mustRevalidate || freshness.hasValidator)
			) {
				putEntry(updated);
			}
			return {shareable: true, entry: updated};
		}

		if (response.status !== 200) {
			if (
				(response.status === 404 || response.status === 410) &&
				isGenerationCurrent(key, generation)
			) {
				deleteEntry(key);
			}
			return {shareable: false, leaderResponse: response};
		}

		const freshness = computeFreshness(response.headers, fetchedAt, ttlMs);
		const contentTypeOk = isCacheableContentType(response.headers, url);
		const declaredLen = response.headers.get("content-length");
		const parsedLen =
			declaredLen && /^\d+$/.test(declaredLen.trim())
				? Number(declaredLen.trim())
				: undefined;

		if (freshness.unshareable) {
			if (isGenerationCurrent(key, generation)) {
				deleteEntry(key);
			}
			return {shareable: false, leaderResponse: response};
		}

		if (
			!contentTypeOk ||
			(parsedLen !== undefined && parsedLen > maxEntryBytes)
		) {
			return {shareable: false, leaderResponse: response};
		}

		const body = new Uint8Array(await response.arrayBuffer());
		const serializedHeaders = serializeHeaders(
			response.headers,
			body.byteLength,
		);
		const entry: CachedEntry = {
			key,
			status: response.status,
			statusText: response.statusText,
			headers: serializedHeaders,
			body,
			bytes: body.byteLength,
			etag: response.headers.get("etag")?.trim() || undefined,
			lastModified:
				response.headers.get("last-modified")?.trim() || undefined,
			fetchedAt,
			expiresAt: freshness.expiresAt,
			mustRevalidate: freshness.mustRevalidate,
		};

		if (body.byteLength > maxEntryBytes) {
			if (isGenerationCurrent(key, generation)) {
				deleteEntry(key);
			}
			return {
				shareable: false,
				leaderResponse: buildResponseFromEntry(entry),
			};
		}

		if (isGenerationCurrent(key, generation)) {
			if (!freshness.mustRevalidate || freshness.hasValidator) {
				putEntry(entry);
			} else {
				deleteEntry(key);
			}
		}

		return {shareable: true, entry};
	}

	async function cachedFetch(
		innerFetch: typeof fetch,
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1],
	): Promise<Response> {
		const details = extractRequestDetails(input, init);
		if (details.signal?.aborted) {
			return Promise.reject(createAbortError(details.signal.reason));
		}
		if (shouldBypassRequest(details, shouldCacheUrl)) {
			bypasses++;
			return innerFetch(input, init);
		}

		const url = details.url!;
		const key = canonicalCacheKey(url);
		const currentTime = now();
		const existing = entries.get(key);
		if (
			existing &&
			!existing.mustRevalidate &&
			currentTime < existing.expiresAt
		) {
			touchEntry(existing);
			hits++;
			return buildResponseFromEntry(existing);
		}

		const running = inflight.get(key);
		if (running) {
			running.activeWaiters++;
			let released = false;
			const releaseWaiter = () => {
				if (released) {
					return;
				}
				released = true;
				running.activeWaiters--;
				if (!running.settled && running.activeWaiters <= 0) {
					running.controller.abort();
				}
			};
			try {
				const outcome = await raceWithSignal(
					running.promise,
					details.signal,
					releaseWaiter,
				);
				if (outcome.shareable) {
					return buildResponseFromEntry(outcome.entry);
				}
				// Unshareable responses (private/no-store/non-JSON/errors) stay with the leader.
				return innerFetch(input, init);
			} finally {
				releaseWaiter();
			}
		}

		misses++;
		const generation = captureGeneration(key);
		const controller = new AbortController();
		const flight: ActiveFlight = {
			controller,
			activeWaiters: 1,
			settled: false,
			leaderAborted: false,
			promise: Promise.resolve() as unknown as Promise<FlightOutcome>,
		};
		flight.promise = executeUpstream(
			innerFetch,
			key,
			url,
			details,
			existing,
			generation,
			controller.signal,
		)
			.then((outcome) => {
				if (!outcome.shareable && flight.leaderAborted) {
					void outcome.leaderResponse.body
						?.cancel()
						.catch(() => undefined);
				}
				return outcome;
			})
			.finally(() => {
				flight.settled = true;
				if (inflight.get(key) === flight) {
					inflight.delete(key);
				}
			});
		// Prevent unhandled rejection when all waiters abort before upstream settles.
		flight.promise.catch(() => undefined);
		inflight.set(key, flight);

		let released = false;
		const releaseLeader = (aborted: boolean) => {
			if (released) {
				return;
			}
			released = true;
			if (aborted) {
				flight.leaderAborted = true;
			}
			flight.activeWaiters--;
			if (!flight.settled && flight.activeWaiters <= 0) {
				flight.controller.abort();
			}
		};

		try {
			const outcome = await raceWithSignal(
				flight.promise,
				details.signal,
				() => releaseLeader(true),
			);
			if (outcome.shareable) {
				return buildResponseFromEntry(outcome.entry);
			}
			return outcome.leaderResponse;
		} finally {
			releaseLeader(false);
		}
	}

	function purge(
		urls?: readonly string[],
		httpOrigins?: readonly string[],
	): string[] {
		if (urls === undefined || urls.length === 0) {
			globalGeneration++;
			urlGeneration.clear();
			inflight.clear();
			const deleted = [...entries.keys()];
			entries.clear();
			totalBytes = 0;
			return deleted;
		}

		const targets = normalizePurgeTargets(urls, httpOrigins);
		const deleted: string[] = [];
		for (const target of targets) {
			urlGeneration.set(target, (urlGeneration.get(target) ?? 0) + 1);
			inflight.delete(target);
			if (deleteEntry(target)) {
				deleted.push(target);
			}
		}
		return deleted;
	}

	return {
		fetch: cachedFetch,
		purge,
		keys: () => [...entries.keys()],
		stats: () => ({
			entries: entries.size,
			maxEntries,
			totalBytes,
			hits,
			revalidated,
			misses,
			bypasses,
			evictions,
		}),
	};
}

type CacheWrapperRecord = {
	state: {active: boolean};
	wrapper: typeof fetch;
	originalFetch: typeof fetch;
	cache: FeatureSourceFetchCache;
};

let activeCacheWrapper: CacheWrapperRecord | undefined;

function deactivateCacheWrapper(record: CacheWrapperRecord): void {
	if (!record.state.active) {
		return;
	}
	record.state.active = false;
	if (globalThis.fetch === record.wrapper) {
		globalThis.fetch = record.originalFetch;
	}
	if (activeCacheWrapper === record) {
		activeCacheWrapper = undefined;
	}
}

export function uninstallFeatureSourceFetchCache(): void {
	if (activeCacheWrapper !== undefined) {
		deactivateCacheWrapper(activeCacheWrapper);
	}
}

/**
 * Wraps `globalThis.fetch` with `cache` and returns a clean uninstall callback.
 * Install after `installHttpsOriginRewrite()` so cache keys stay on the
 * original pre-rewrite URLs expected by `/purge` and `/v1/purge`.
 */
export function installFeatureSourceFetchCache(
	cache: FeatureSourceFetchCache,
): () => void {
	const originalFetch = globalThis.fetch;
	const state = {active: true};
	const wrapper: typeof fetch = function mapsightSsrFeatureCacheFetch(
		input: Parameters<typeof fetch>[0],
		init?: Parameters<typeof fetch>[1],
	): Promise<Response> {
		if (!state.active) {
			return originalFetch(input, init);
		}
		return cache.fetch(originalFetch, input, init);
	};
	const record: CacheWrapperRecord = {state, wrapper, originalFetch, cache};
	activeCacheWrapper = record;
	globalThis.fetch = wrapper;
	return () => deactivateCacheWrapper(record);
}
