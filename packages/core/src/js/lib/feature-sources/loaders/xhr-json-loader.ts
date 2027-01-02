import {
	cacheControlFromHeaders,
	correctedInitialAgeSec,
} from "@/lib/feature-sources/cache/http-freshness";
import {rememberLoadTime} from "@/lib/feature-sources/load-time";
import {parseRetryAfter} from "@/lib/feature-sources/retry-delay";
import type {FeatureSourceData} from "@/lib/feature-sources/types";

export type XhrJsonLoaderState = {
	url?: string;
};

export type XhrJsonConditionalRequest = {
	ifNoneMatch?: string;
	ifModifiedSince?: string;
	signal?: AbortSignal;
};

export type XhrJsonFetchResult = {
	status: number;
	notModified: boolean;
	data?: FeatureSourceData;
	etag?: string;
	lastModified?: string;
	cacheControl?: string;
	expires?: string;
	age?: string;
	date?: string;
	ageSec: number;
	/** Response-header time; cache writers must not replace this with a later Date.now(). */
	fetchedAt: number;
};

export class XhrJsonHttpError extends Error {
	readonly status: number;
	/** Wait that a 429 or 503 response asked for with `Retry-After`. */
	readonly retryAfterMs?: number;

	constructor(status: number, statusText: string, retryAfterMs?: number) {
		const detail = statusText.trim();
		super(detail ? `HTTP ${status} ${detail}` : `HTTP ${status}`);
		this.name = "XhrJsonHttpError";
		this.status = status;
		this.retryAfterMs = retryAfterMs;
	}
}

export class XhrJsonPayloadError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "XhrJsonPayloadError";
	}
}

function assertFeatureSourceData(
	body: unknown,
): asserts body is FeatureSourceData {
	if (typeof body !== "object" || body === null || Array.isArray(body)) {
		throw new XhrJsonPayloadError("Expected a JSON object");
	}
	if ("features" in body && !Array.isArray(body.features)) {
		throw new XhrJsonPayloadError("Expected features to be an array");
	}
}

/** RFC 5861 stale-if-error: 5xx or a failure that is not an HTTP status (excluding explicit aborts). */
export function allowsStaleIfErrorForFailure(error: unknown): boolean {
	if (
		error &&
		typeof error === "object" &&
		(error as {name?: unknown}).name === "AbortError"
	) {
		return false;
	}
	if (error instanceof XhrJsonHttpError) {
		return error.status >= 500 && error.status <= 599;
	}
	return true;
}

const locationBaseUrl = (() => {
	if (typeof window === "undefined" || !window.location) {
		return undefined;
	}
	return window.location.href;
})();

export function resolveXhrJsonUrl(url: string): string {
	return new URL(
		url,
		(typeof global !== "undefined" &&
			"baseUrl" in global &&
			typeof global.baseUrl === "string" &&
			global.baseUrl) ||
			locationBaseUrl ||
			"http://localhost/",
	).href;
}

function maySendConditionalHeaders(url: string): boolean {
	if (typeof window === "undefined" || !window.location) {
		return true;
	}
	try {
		return (
			new URL(resolveXhrJsonUrl(url)).origin === window.location.origin
		);
	} catch {
		return false;
	}
}

function readHeader(
	headers: {get(name: string): string | null} | undefined,
	name: string,
): string | undefined {
	const value = headers?.get(name)?.trim();
	return value ? value : undefined;
}

export async function fetchXhrJson(
	url: string,
	conditional: XhrJsonConditionalRequest = {},
): Promise<XhrJsonFetchResult> {
	const headers: Record<string, string> = {};
	if (maySendConditionalHeaders(url)) {
		if (conditional.ifNoneMatch) {
			headers["If-None-Match"] = conditional.ifNoneMatch;
		}
		if (conditional.ifModifiedSince) {
			headers["If-Modified-Since"] = conditional.ifModifiedSince;
		}
	}

	const requestTime = Date.now();
	const fetchInit: RequestInit = {
		redirect: "follow",
		headers,
		...(conditional.signal ? {signal: conditional.signal} : {}),
	};
	const response = await fetch(resolveXhrJsonUrl(url), fetchInit);
	const responseTime = Date.now();
	const cacheControl = readHeader(response.headers, "Cache-Control");
	const pragma = readHeader(response.headers, "Pragma");
	const age = readHeader(response.headers, "Age");
	const date = readHeader(response.headers, "Date");

	const meta = {
		status: response.status,
		etag: readHeader(response.headers, "ETag"),
		lastModified: readHeader(response.headers, "Last-Modified"),
		cacheControl: cacheControlFromHeaders({cacheControl, pragma}),
		expires: readHeader(response.headers, "Expires"),
		age,
		date,
		ageSec: correctedInitialAgeSec({
			ageHeader: age,
			dateHeader: date,
			requestTime,
			responseTime,
		}),
		fetchedAt: responseTime,
	};

	if (response.status === 304) {
		if (!("If-None-Match" in headers || "If-Modified-Since" in headers)) {
			throw new XhrJsonHttpError(
				304,
				response.statusText || "Not Modified",
			);
		}
		return {...meta, notModified: true};
	}

	if (!response.ok) {
		const asksToWait = response.status === 429 || response.status === 503;
		throw new XhrJsonHttpError(
			response.status,
			response.statusText,
			asksToWait
				? parseRetryAfter(
						readHeader(response.headers, "Retry-After"),
						date,
					)
				: undefined,
		);
	}

	const data: unknown = await response.json();
	assertFeatureSourceData(data);
	rememberLoadTime(data, responseTime);

	return {
		...meta,
		notModified: false,
		data,
	};
}

export async function load(
	state: XhrJsonLoaderState,
	options?: {signal?: AbortSignal},
): Promise<FeatureSourceData | undefined> {
	if (!state.url) {
		throw new Error("url missing");
	}

	const result = await fetchXhrJson(
		state.url,
		options?.signal ? {signal: options.signal} : undefined,
	);
	return result.data;
}
