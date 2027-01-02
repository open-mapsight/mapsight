import {afterEach, describe, expect, it, vi} from "vitest";

import {
	createFeatureSourceFetchCache,
	featureCacheOptionsFromEnv,
	installFeatureSourceFetchCache,
	parseFeatureCacheMaxEntries,
	parseFeatureCacheMaxEntryBytes,
	parseFeatureCacheTtlMs,
	uninstallFeatureSourceFetchCache,
} from "./feature-source-cache.ts";
import {
	installHttpsOriginRewrite,
	uninstallHttpsOriginRewrite,
} from "./proxy.ts";

function inputHref(input: Parameters<typeof fetch>[0]): string {
	if (typeof input === "string") {
		return input;
	}
	if (input instanceof URL) {
		return input.href;
	}
	return input.url;
}

function jsonResponse(
	body: unknown,
	headers: Record<string, string> = {},
	status = 200,
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/geo+json; charset=utf-8",
			...headers,
		},
	});
}

describe("feature cache env parsing", () => {
	it("defaults to disabled (opt-in)", () => {
		expect(parseFeatureCacheMaxEntries(undefined)).toBe(0);
		expect(parseFeatureCacheMaxEntries("")).toBe(0);
		expect(parseFeatureCacheMaxEntries("0")).toBe(0);
		expect(featureCacheOptionsFromEnv({})).toBeUndefined();
		expect(
			featureCacheOptionsFromEnv({
				MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS: "60000",
			}),
		).toBeUndefined();
	});

	it("enables cache when MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES > 0", () => {
		expect(
			featureCacheOptionsFromEnv({
				MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES: " 64 ",
				MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS: "120000",
				MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES: "2097152",
			}),
		).toEqual({
			maxEntries: 64,
			ttlMs: 120_000,
			maxEntryBytes: 2_097_152,
		});
	});

	it("rejects invalid cache env values", () => {
		for (const bad of ["-1", "1.5", "abc", "10001"]) {
			expect(() => parseFeatureCacheMaxEntries(bad)).toThrow(
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES/,
			);
		}
		for (const bad of ["0", "-5", "10s", "86400001"]) {
			expect(() => parseFeatureCacheTtlMs(bad)).toThrow(
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS/,
			);
		}
		for (const bad of ["0", "-1", "5mb", "104857601"]) {
			expect(() => parseFeatureCacheMaxEntryBytes(bad)).toThrow(
				/Invalid MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES/,
			);
		}
	});
});

describe("createFeatureSourceFetchCache", () => {
	it("serves repeated GET JSON/GeoJSON requests from memory within TTL", async () => {
		let clock = 10_000;
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
			now: () => clock,
		});
		const inner = vi.fn<typeof fetch>(() =>
			Promise.resolve(
				jsonResponse({
					type: "FeatureCollection",
					features: [{id: "a"}],
				}),
			),
		);

		const r1 = await cache.fetch(
			inner,
			"https://data.example.test/a.geojson",
		);
		const r2 = await cache.fetch(
			inner,
			"https://data.example.test/a.geojson#hash",
		);
		expect(inner).toHaveBeenCalledTimes(1);
		expect(await r1.json()).toEqual({
			type: "FeatureCollection",
			features: [{id: "a"}],
		});
		expect(await r2.json()).toEqual({
			type: "FeatureCollection",
			features: [{id: "a"}],
		});
		expect(cache.stats()).toMatchObject({
			entries: 1,
			hits: 1,
			misses: 1,
			evictions: 0,
		});

		// Expire TTL -> refetches
		clock += 60_000;
		await cache.fetch(inner, "https://data.example.test/a.geojson");
		expect(inner).toHaveBeenCalledTimes(2);
	});

	it("enforces maxEntries with LRU eviction", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 2,
			ttlMs: 60_000,
		});
		const inner = vi.fn<typeof fetch>((input) =>
			Promise.resolve(jsonResponse({url: inputHref(input)})),
		);

		await cache.fetch(inner, "https://data.example.test/1.geojson");
		await cache.fetch(inner, "https://data.example.test/2.geojson");
		// Touch 1 so 2 becomes least-recently used
		await cache.fetch(inner, "https://data.example.test/1.geojson");
		await cache.fetch(inner, "https://data.example.test/3.geojson");

		expect(cache.keys()).toEqual([
			"https://data.example.test/1.geojson",
			"https://data.example.test/3.geojson",
		]);
		expect(cache.stats()).toMatchObject({
			entries: 2,
			maxEntries: 2,
			evictions: 1,
		});

		// Fetching 2 misses again and evicts 1
		await cache.fetch(inner, "https://data.example.test/2.geojson");
		expect(inner).toHaveBeenCalledTimes(4);
		expect(cache.keys()).toEqual([
			"https://data.example.test/3.geojson",
			"https://data.example.test/2.geojson",
		]);
	});

	it("clamps origin max-age / s-maxage / Expires to ttlMs", async () => {
		let clock = 100_000;
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 30_000,
			now: () => clock,
		});
		const inner = vi.fn<typeof fetch>((input) => {
			const url = inputHref(input);
			if (url.endsWith("/short.geojson")) {
				return Promise.resolve(
					jsonResponse(
						{kind: "short"},
						{"Cache-Control": "public, max-age=5"},
					),
				);
			}
			if (url.endsWith("/smax.geojson")) {
				return Promise.resolve(
					jsonResponse(
						{kind: "smax"},
						{"Cache-Control": "public, max-age=60, s-maxage=10"},
					),
				);
			}
			return Promise.resolve(
				jsonResponse(
					{kind: "long"},
					{"Cache-Control": "public, max-age=3600"},
				),
			);
		});

		await cache.fetch(inner, "https://data.example.test/short.geojson");
		await cache.fetch(inner, "https://data.example.test/smax.geojson");
		await cache.fetch(inner, "https://data.example.test/long.geojson");
		expect(inner).toHaveBeenCalledTimes(3);

		clock += 6_000;
		await cache.fetch(inner, "https://data.example.test/short.geojson");
		await cache.fetch(inner, "https://data.example.test/smax.geojson");
		await cache.fetch(inner, "https://data.example.test/long.geojson");
		expect(inner).toHaveBeenCalledTimes(4); // only short expired

		clock += 5_000; // total +11s -> s-maxage=10 expired, long still fresh
		await cache.fetch(inner, "https://data.example.test/smax.geojson");
		await cache.fetch(inner, "https://data.example.test/long.geojson");
		expect(inner).toHaveBeenCalledTimes(5);

		clock += 20_000; // total +31s -> clamped ttlMs=30s expired on long
		await cache.fetch(inner, "https://data.example.test/long.geojson");
		expect(inner).toHaveBeenCalledTimes(6);
	});

	it("revalidates expired and no-cache entries via ETag/Last-Modified and handles 304", async () => {
		let clock = 50_000;
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 10_000,
			now: () => clock,
		});
		let version = 1;
		const seenIfNoneMatch: Array<string | null> = [];
		const inner = vi.fn<typeof fetch>((_input, init) => {
			const headers = new Headers(init?.headers);
			const inm = headers.get("if-none-match");
			seenIfNoneMatch.push(inm);
			const currentEtag = `W/"v${version}"`;
			if (inm === currentEtag) {
				return Promise.resolve(
					new Response(null, {
						status: 304,
						headers: {
							ETag: currentEtag,
							"Cache-Control": "public, max-age=10",
						},
					}),
				);
			}
			return Promise.resolve(
				jsonResponse(
					{version},
					{ETag: currentEtag, "Cache-Control": "public, max-age=10"},
				),
			);
		});

		const first = await cache.fetch(
			inner,
			"https://data.example.test/places.geojson",
		);
		expect(first.status).toBe(200);
		expect(await first.json()).toEqual({version: 1});

		// Expire -> sends If-None-Match -> receives 304 -> caller still gets 200 with cached body
		clock += 11_000;
		const revalidated = await cache.fetch(
			inner,
			"https://data.example.test/places.geojson",
		);
		expect(revalidated.status).toBe(200);
		expect(await revalidated.json()).toEqual({version: 1});
		expect(seenIfNoneMatch).toEqual([null, 'W/"v1"']);
		expect(cache.stats().revalidated).toBe(1);

		// Fresh again after 304!
		const freshAgain = await cache.fetch(
			inner,
			"https://data.example.test/places.geojson",
		);
		expect(await freshAgain.json()).toEqual({version: 1});
		expect(inner).toHaveBeenCalledTimes(2);

		// Advance past TTL and bump upstream version -> receives 200 with new body
		version = 2;
		clock += 11_000;
		const updated = await cache.fetch(
			inner,
			"https://data.example.test/places.geojson",
		);
		expect(await updated.json()).toEqual({version: 2});
		expect(seenIfNoneMatch).toEqual([null, 'W/"v1"', 'W/"v1"']);
	});

	it("stores Cache-Control: no-cache responses with ETag and always revalidates", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		const inner = vi.fn<typeof fetch>((_input, init) => {
			const inm = new Headers(init?.headers).get("if-none-match");
			if (inm === 'W/"stable"') {
				return Promise.resolve(
					new Response(null, {
						status: 304,
						headers: {
							ETag: 'W/"stable"',
							"Cache-Control": "no-cache",
						},
					}),
				);
			}
			return Promise.resolve(
				jsonResponse(
					{stable: true},
					{ETag: 'W/"stable"', "Cache-Control": "no-cache"},
				),
			);
		});

		const r1 = await cache.fetch(
			inner,
			"https://data.example.test/live.geojson",
		);
		const r2 = await cache.fetch(
			inner,
			"https://data.example.test/live.geojson",
		);
		expect(await r1.json()).toEqual({stable: true});
		expect(await r2.json()).toEqual({stable: true});
		expect(inner).toHaveBeenCalledTimes(2);
		expect(cache.stats().revalidated).toBe(1);
	});

	it("bypasses cache on caller conditional, auth, cookie, range, non-GET, and no-cache requests", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		const inner = vi.fn<typeof fetch>((_input, init) => {
			const headers = new Headers(init?.headers);
			if (headers.get("if-none-match") === 'W/"caller"') {
				return Promise.resolve(new Response(null, {status: 304}));
			}
			return Promise.resolve(jsonResponse({ok: true}));
		});

		// Warm cache first
		await cache.fetch(inner, "https://data.example.test/a.geojson");
		expect(inner).toHaveBeenCalledTimes(1);

		// Caller sends If-None-Match -> bypasses and observes real 304
		const cond = await cache.fetch(
			inner,
			"https://data.example.test/a.geojson",
			{
				headers: {"If-None-Match": 'W/"caller"'},
			},
		);
		expect(cond.status).toBe(304);

		// Other bypass cases
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			headers: {"If-Modified-Since": "Wed, 21 Oct 2026 07:28:00 GMT"},
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			headers: {Authorization: "Bearer secret"},
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			headers: {Cookie: "session=abc"},
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			headers: {Range: "bytes=0-10"},
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			headers: {"Cache-Control": "no-cache"},
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			cache: "no-store",
		});
		await cache.fetch(inner, "https://data.example.test/a.geojson", {
			method: "POST",
		});

		expect(inner).toHaveBeenCalledTimes(9);
		expect(cache.stats().bypasses).toBe(8);
	});

	it("never caches no-store, private, Set-Cookie, Vary: *, non-JSON, non-200, or oversized bodies", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 10,
			ttlMs: 60_000,
			maxEntryBytes: 64,
		});
		const responses: Record<string, () => Response> = {
			"/no-store.geojson": () =>
				jsonResponse({ok: 1}, {"Cache-Control": "no-store"}),
			"/private.geojson": () =>
				jsonResponse({ok: 1}, {"Cache-Control": "private, max-age=60"}),
			"/cookie.geojson": () =>
				jsonResponse({ok: 1}, {"Set-Cookie": "sid=1; HttpOnly"}),
			"/vary-star.geojson": () => jsonResponse({ok: 1}, {Vary: "*"}),
			"/vary-auth.geojson": () =>
				jsonResponse({ok: 1}, {Vary: "Accept-Encoding, Authorization"}),
			"/details.html": () =>
				new Response("<p>Details</p>", {
					status: 200,
					headers: {"Content-Type": "text/html; charset=utf-8"},
				}),
			"/missing.geojson": () =>
				jsonResponse({error: "not found"}, {}, 404),
			"/big.geojson": () => jsonResponse({pad: "x".repeat(200)}),
		};
		const inner = vi.fn<typeof fetch>((input) => {
			const pathname = new URL(inputHref(input)).pathname;
			return Promise.resolve(responses[pathname]!());
		});

		for (const pathname of Object.keys(responses)) {
			await cache.fetch(inner, `https://data.example.test${pathname}`);
			await cache.fetch(inner, `https://data.example.test${pathname}`);
		}
		expect(inner).toHaveBeenCalledTimes(Object.keys(responses).length * 2);
		expect(cache.keys()).toEqual([]);
	});

	it("coalesces concurrent misses into a single upstream fetch with independent Response bodies", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const inner = vi.fn<typeof fetch>(async () => {
			await gate;
			return jsonResponse({features: [1, 2, 3]});
		});

		const pending = Array.from({length: 12}, () =>
			cache.fetch(inner, "https://data.example.test/shared.geojson"),
		);
		release();
		const results = await Promise.all(pending);
		const payloads = await Promise.all(results.map((r) => r.json()));

		expect(inner).toHaveBeenCalledTimes(1);
		for (const payload of payloads) {
			expect(payload).toEqual({features: [1, 2, 3]});
		}
	});

	it("isolates per-waiter AbortSignals and only aborts upstream when all waiters abort", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		let upstreamSignal: AbortSignal | undefined;
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const inner = vi.fn<typeof fetch>(async (_input, init) => {
			upstreamSignal = init?.signal ?? undefined;
			await gate;
			if (upstreamSignal?.aborted) {
				throw new DOMException("aborted", "AbortError");
			}
			return jsonResponse({ok: true});
		});

		const abortA = new AbortController();
		const abortB = new AbortController();
		const reqA = cache.fetch(
			inner,
			"https://data.example.test/slow.geojson",
			{
				signal: abortA.signal,
			},
		);
		const reqB = cache.fetch(
			inner,
			"https://data.example.test/slow.geojson",
			{
				signal: abortB.signal,
			},
		);

		abortA.abort(new Error("timeout-a"));
		await expect(reqA).rejects.toThrow("timeout-a");
		expect(upstreamSignal?.aborted).toBe(false);

		release();
		const resB = await reqB;
		expect(await resB.json()).toEqual({ok: true});
		expect(inner).toHaveBeenCalledTimes(1);

		// When all waiters abort, upstream signal aborts too.
		let secondSignal: AbortSignal | undefined;
		const innerNever = vi.fn<typeof fetch>((_input, init) => {
			secondSignal = init?.signal ?? undefined;
			return new Promise<Response>(() => {});
		});
		const abortC = new AbortController();
		const reqC = cache.fetch(
			innerNever,
			"https://data.example.test/hang.geojson",
			{signal: abortC.signal},
		);
		abortC.abort(new Error("timeout-c"));
		await expect(reqC).rejects.toThrow("timeout-c");
		expect(secondSignal?.aborted).toBe(true);
	});

	it("does not share private/no-store bodies with concurrent waiters", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		let call = 0;
		let releaseFirst!: () => void;
		const gate = new Promise<void>((resolve) => {
			releaseFirst = resolve;
		});
		const inner = vi.fn<typeof fetch>(async () => {
			const n = ++call;
			if (n === 1) {
				await gate;
			}
			return jsonResponse({request: n}, {"Cache-Control": "private"});
		});

		const p1 = cache.fetch(
			inner,
			"https://data.example.test/private.geojson",
		);
		const p2 = cache.fetch(
			inner,
			"https://data.example.test/private.geojson",
		);
		releaseFirst();

		const [r1, r2] = await Promise.all([p1, p2]);
		expect(await r1.json()).toEqual({request: 1});
		expect(await r2.json()).toEqual({request: 2});
		expect(inner).toHaveBeenCalledTimes(2);
		expect(cache.keys()).toEqual([]);
	});

	it("prevents pre-purge in-flight fetches from repopulating stale data after purge()", async () => {
		const cache = createFeatureSourceFetchCache({
			maxEntries: 4,
			ttlMs: 60_000,
		});
		let releaseStale!: () => void;
		const staleGate = new Promise<void>((resolve) => {
			releaseStale = resolve;
		});
		let calls = 0;
		const inner = vi.fn<typeof fetch>(async () => {
			const n = ++calls;
			if (n === 1) {
				await staleGate;
				return jsonResponse({version: "pre-publish"});
			}
			return jsonResponse({version: "post-publish"});
		});

		const staleReq = cache.fetch(
			inner,
			"https://data.example.test/feed.geojson",
		);
		// Purge while request 1 is still in flight
		expect(cache.purge(["https://data.example.test/feed.geojson"])).toEqual(
			[],
		);

		// Request 2 starts after purge and immediately gets post-publish data
		const freshReq = await cache.fetch(
			inner,
			"https://data.example.test/feed.geojson",
		);
		expect(await freshReq.json()).toEqual({version: "post-publish"});

		// Now stale request 1 finishes — must NOT overwrite post-publish entry!
		releaseStale();
		expect(await (await staleReq).json()).toEqual({version: "pre-publish"});

		const cachedAfter = await cache.fetch(
			inner,
			"https://data.example.test/feed.geojson",
		);
		expect(await cachedAfter.json()).toEqual({version: "post-publish"});
		expect(inner).toHaveBeenCalledTimes(2);
	});
});

describe("installFeatureSourceFetchCache + installHttpsOriginRewrite interplay", () => {
	const originalFetch = globalThis.fetch;

	afterEach(() => {
		uninstallFeatureSourceFetchCache();
		uninstallHttpsOriginRewrite();
		globalThis.fetch = originalFetch;
	});

	it("keys by pre-rewrite https URL, fetches via http, purges by either scheme, and restores fetch cleanly", async () => {
		const seenUrls: string[] = [];
		const baseFetch = vi.fn<typeof fetch>((input) => {
			seenUrls.push(inputHref(input));
			return Promise.resolve(jsonResponse({ok: true}));
		});
		globalThis.fetch = baseFetch;

		const httpOrigins = installHttpsOriginRewrite({
			MAPSIGHT_SSR_HTTP_ORIGINS: "maps.example.test",
		});
		const cache = createFeatureSourceFetchCache({
			maxEntries: 8,
			ttlMs: 60_000,
		});
		const uninstall = installFeatureSourceFetchCache(cache);

		await globalThis.fetch("https://maps.example.test/data/places.geojson");
		await globalThis.fetch("https://maps.example.test/data/places.geojson");

		expect(seenUrls).toEqual([
			"http://maps.example.test/data/places.geojson",
		]);
		expect(cache.keys()).toEqual([
			"https://maps.example.test/data/places.geojson",
		]);

		// Purging via http:// URL also drops the https:// key when host is in httpOrigins
		expect(
			cache.purge(
				["http://maps.example.test/data/places.geojson"],
				httpOrigins,
			),
		).toEqual(["https://maps.example.test/data/places.geojson"]);
		expect(cache.keys()).toEqual([]);

		uninstall();
		uninstallHttpsOriginRewrite();
		expect(globalThis.fetch).toBe(baseFetch);
	});
});
