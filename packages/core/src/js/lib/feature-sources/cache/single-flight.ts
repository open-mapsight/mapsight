import {documentCacheKeyMatchesUrl} from "@/lib/feature-sources/cache/build-cache-key";
import {
	type CacheTtlPolicy,
	resolveCacheTtlPolicy,
} from "@/lib/feature-sources/cache/http-freshness";
import type {FeatureSourceCache} from "@/lib/feature-sources/cache/types";
import {resolveXhrJsonUrl} from "@/lib/feature-sources/loaders/xhr-json-loader";

type ShareableFlightResult<T> = {share: true; value: T} | {share: false};

type ActiveFlight<T = unknown> = {
	promise: Promise<ShareableFlightResult<T>>;
	controller: AbortController;
	waiters: number;
};

type CacheFlightState = {
	generation: number;
	urlGeneration: Map<string, number>;
	inflight: Map<string, ActiveFlight>;
	writeChain: Promise<void>;
};

const stateByCache = new WeakMap<FeatureSourceCache, CacheFlightState>();

function flightState(cache: FeatureSourceCache): CacheFlightState {
	let state = stateByCache.get(cache);
	if (!state) {
		state = {
			generation: 0,
			urlGeneration: new Map(),
			inflight: new Map(),
			writeChain: Promise.resolve(),
		};
		stateByCache.set(cache, state);
	}
	return state;
}

export type CacheWriteGeneration = {
	global: number;
	url: number;
};

export type SingleFlightOptions = {
	signal?: AbortSignal;
	onCoalesce?: (waiters: number) => void;
	onAbort?: (abortedFlight: boolean) => void;
};

export function createAbortError(reason?: unknown): Error {
	if (reason instanceof Error) {
		return reason;
	}
	const message =
		typeof reason === "string" && reason.length > 0
			? reason
			: "The operation was aborted.";
	if (typeof DOMException !== "undefined") {
		return new DOMException(message, "AbortError");
	}
	const error = new Error(message);
	error.name = "AbortError";
	return error;
}

export function isAbortError(error: unknown): boolean {
	if (!error || typeof error !== "object") {
		return false;
	}
	return (error as {name?: unknown}).name === "AbortError";
}

/**
 * Serialize generation checks with `put`/`delete` so a purge cannot finish
 * while an already-started adapter write is still pending.
 */
export async function withDocumentCacheWrite<T>(
	cache: FeatureSourceCache,
	fn: () => Promise<T>,
): Promise<T> {
	const state = flightState(cache);
	const previous = state.writeChain;
	let release: () => void = () => undefined;
	state.writeChain = new Promise<void>((resolve) => {
		release = resolve;
	});
	await previous;
	try {
		return await fn();
	} finally {
		release();
	}
}

/**
 * Drop in-flight joins and reject later `put`s for work started before this
 * call. Omit `urls` (or pass []) to bust the whole adapter.
 */
function inflightSlot(
	shared: boolean,
	key: string,
	ttl?: Partial<CacheTtlPolicy>,
): string {
	const policy = resolveCacheTtlPolicy(ttl);
	return `${shared ? "s" : "p"}\0${policy.minMs},${policy.defaultMs},${policy.maxMs}\0${key}`;
}

function inflightDocumentKey(slot: string): string {
	const sep = slot.lastIndexOf("\0");
	return sep === -1 ? slot : slot.slice(sep + 1);
}

export function bumpDocumentCacheGeneration(
	cache: FeatureSourceCache,
	urls?: readonly string[],
): void {
	const state = flightState(cache);
	const unique = [
		...new Set((urls ?? []).map((url) => url.trim()).filter(Boolean)),
	];
	if (unique.length === 0) {
		state.generation += 1;
		state.inflight.clear();
		state.urlGeneration.clear();
		return;
	}

	for (const url of unique) {
		const resolved = resolveXhrJsonUrl(url);
		state.urlGeneration.set(
			resolved,
			(state.urlGeneration.get(resolved) ?? 0) + 1,
		);
		for (const key of [...state.inflight.keys()]) {
			if (documentCacheKeyMatchesUrl(inflightDocumentKey(key), url)) {
				state.inflight.delete(key);
			}
		}
	}
}

export function captureCacheWriteGeneration(
	cache: FeatureSourceCache,
	url: string,
): CacheWriteGeneration {
	const state = flightState(cache);
	const resolved = resolveXhrJsonUrl(url);
	return {
		global: state.generation,
		url: state.urlGeneration.get(resolved) ?? 0,
	};
}

export function isCacheWriteGenerationCurrent(
	cache: FeatureSourceCache,
	url: string,
	generation: CacheWriteGeneration,
): boolean {
	const state = flightState(cache);
	if (generation.global !== state.generation) {
		return false;
	}
	return (
		generation.url ===
		(state.urlGeneration.get(resolveXhrJsonUrl(url)) ?? 0)
	);
}

function waitForFlight<T>(
	state: CacheFlightState,
	slot: string,
	flight: ActiveFlight<T>,
	signal?: AbortSignal,
	onAbort?: (abortedFlight: boolean) => void,
): Promise<ShareableFlightResult<T>> {
	if (!signal) {
		return flight.promise.finally(() => {
			flight.waiters = Math.max(0, flight.waiters - 1);
		});
	}

	return new Promise<ShareableFlightResult<T>>((resolve, reject) => {
		let done = false;

		const onSignalAbort = () => {
			if (done) {
				return;
			}
			done = true;
			flight.waiters = Math.max(0, flight.waiters - 1);
			const abortError = createAbortError(signal.reason);
			const shouldAbortFlight = flight.waiters === 0;
			if (shouldAbortFlight) {
				if (state.inflight.get(slot) === flight) {
					state.inflight.delete(slot);
				}
				flight.controller.abort(abortError);
			}
			onAbort?.(shouldAbortFlight);
			reject(abortError);
		};

		if (signal.aborted) {
			onSignalAbort();
			return;
		}

		signal.addEventListener("abort", onSignalAbort, {once: true});

		flight.promise.then(
			(value) => {
				if (done) {
					return;
				}
				done = true;
				signal.removeEventListener("abort", onSignalAbort);
				flight.waiters = Math.max(0, flight.waiters - 1);
				resolve(value);
			},
			(error: unknown) => {
				if (done) {
					return;
				}
				done = true;
				signal.removeEventListener("abort", onSignalAbort);
				flight.waiters = Math.max(0, flight.waiters - 1);
				reject(
					error instanceof Error ? error : new Error(String(error)),
				);
			},
		);
	});
}

/**
 * One in-flight loader per cache key so a stampede shares a single fetch.
 * Waiters do not observe `value` unless the leader marked the result
 * shareable. Unshareable bodies stay with the leader; waiters run `load`
 * themselves.
 *
 * Supports per-waiter `AbortSignal` isolation: aborting one waiter rejects only
 * that waiter while keeping the shared flight alive for remaining waiters. Only
 * when the last waiter aborts is the flight `AbortSignal` aborted.
 */
export async function singleFlightIfShareable<T>(
	cache: FeatureSourceCache,
	key: string,
	load: (flightSignal?: AbortSignal) => Promise<{value: T; share: boolean}>,
	shared = false,
	ttl?: Partial<CacheTtlPolicy>,
	options?: SingleFlightOptions,
): Promise<T> {
	const signal = options?.signal;
	if (signal?.aborted) {
		options?.onAbort?.(false);
		throw createAbortError(signal.reason);
	}

	const state = flightState(cache);
	const slot = inflightSlot(shared, key, ttl);
	const existing = state.inflight.get(slot) as ActiveFlight<T> | undefined;
	if (existing) {
		existing.waiters += 1;
		options?.onCoalesce?.(existing.waiters);
		const joined = await waitForFlight(
			state,
			slot,
			existing,
			signal,
			options?.onAbort,
		);
		if (joined.share) {
			return joined.value;
		}
		if (signal?.aborted) {
			throw createAbortError(signal.reason);
		}
		const own = await load(signal);
		return own.value;
	}

	let local: T | undefined;
	let hasLocal = false;
	const controller = new AbortController();
	const flight: ActiveFlight<T> = {
		promise: Promise.resolve({share: false as const}),
		controller,
		waiters: 1,
	};
	const pending = (async (): Promise<ShareableFlightResult<T>> => {
		const result = await load(signal ? controller.signal : undefined);
		if (result.share) {
			return {share: true as const, value: result.value};
		}
		local = result.value;
		hasLocal = true;
		return {share: false as const};
	})().finally(() => {
		if (state.inflight.get(slot) === flight) {
			state.inflight.delete(slot);
		}
	});
	// Prevent unhandled rejections if every waiter aborts before `load()` settles.
	pending.catch(() => undefined);
	flight.promise = pending;
	state.inflight.set(slot, flight);

	const published = await waitForFlight(
		state,
		slot,
		flight,
		signal,
		options?.onAbort,
	);
	if (published.share) {
		return published.value;
	}
	if (hasLocal) {
		return local as T;
	}
	if (signal?.aborted) {
		throw createAbortError(signal.reason);
	}
	const own = await load(signal);
	return own.value;
}
