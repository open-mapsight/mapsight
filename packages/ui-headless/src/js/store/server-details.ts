import {siteConfig} from "../config";
import type {DetailsUrlOptions, HeadlessCreateOptions} from "../types";

const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

/** Origins come from data, so their number has no limit of its own. */
const MAX_WARNINGS = 50;
const warnings = new Set<string>();

/**
 * Returns a function that loads the document behind a feature's `detailsUrl`
 * during a server render. Without a function or a document, the browser has to
 * load it. `signal` ends the request.
 */
export type ServerDetailsLoader = (
	url: string,
	signal?: AbortSignal,
) => (() => Promise<string | undefined>) | undefined;

/** Extra argument of the thunk middleware in stores for server rendering. */
export type ServerThunkArgument = {
	loadDetailsOnServer: ServerDetailsLoader;
	/** Aborted from the end of an asynchronous render until the next render. */
	getRenderSignal?: () => AbortSignal | undefined;
};

function warnOnce(message: string) {
	if (!warnings.has(message) && warnings.size < MAX_WARNINGS) {
		warnings.add(message);
		console.warn(`[mapsight] ${message}`);
	}
}

function parseUrl(url: string, base?: URL): URL | undefined {
	try {
		return new URL(url, base);
	} catch {
		return undefined;
	}
}

function isHttp({protocol}: URL) {
	return protocol === "https:" || protocol === "http:";
}

function parseOrigins(entries: readonly string[]): Set<string> {
	const origins = new Set<string>();
	for (const entry of entries) {
		const url = parseUrl(entry);
		// `href` is longer if there is a path, a query or a user name.
		if (
			url &&
			isHttp(url) &&
			url.href === `${url.origin}/` &&
			!url.hostname.includes("*")
		) {
			origins.add(url.origin);
		} else {
			warnOnce(
				`createOptions.detailsUrlOrigins: ignoring "${entry}", which is not an origin such as "https://data.example.org".`,
			);
		}
	}
	return origins;
}

function resolveDetailsUrl(url: string, baseUrl: string): URL | undefined {
	const absolute = parseUrl(url);
	if (absolute) {
		return absolute;
	}
	const base = parseUrl(baseUrl);
	// The server does not know the page that other relative addresses refer to.
	if (!base || !url.startsWith("/")) {
		return undefined;
	}
	const resolved = parseUrl(url, base);
	// Some spellings, such as `/\host`, name another host like `//host` does.
	return resolved?.origin === base.origin
		? parseUrl(baseUrl.replace(/\/*$/, "") + url)
		: resolved;
}

async function readText(response: Response): Promise<string | undefined> {
	if (!response.body) {
		return response.text();
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let size = 0;
	let text = "";
	for (;;) {
		const {done, value} = await reader.read();
		if (done) {
			return text + decoder.decode();
		}
		size += value.byteLength;
		if (size > MAX_BYTES) {
			return undefined;
		}
		text += decoder.decode(value, {stream: true});
	}
}

export function createServerDetailsLoader(
	getBaseUrl: () => string,
	{
		detailsUrlOrigins = [],
		dangerouslyAllowAnyDetailsUrlOrigin = false,
	}: DetailsUrlOptions = {},
): ServerDetailsLoader {
	const listedOrigins = parseOrigins(detailsUrlOrigins);

	function isAllowed(target: URL): boolean {
		if (!isHttp(target) || target.username || target.password) {
			warnOnce(
				`The server does not load feature details from ${target.protocol}//${target.host}, because the address contains a user name or is not http(s). The browser loads them instead.`,
			);
			return false;
		}
		if (
			dangerouslyAllowAnyDetailsUrlOrigin ||
			listedOrigins.has(target.origin) ||
			parseUrl(getBaseUrl())?.origin === target.origin
		) {
			return true;
		}
		warnOnce(
			`The server does not load feature details from ${target.origin}, because it is neither the origin of createOptions.baseUrl nor listed in createOptions.detailsUrlOrigins. The browser loads them instead.`,
		);
		return false;
	}

	async function load(
		start: URL,
		signal?: AbortSignal,
	): Promise<string | undefined> {
		const stop = (reason: string) => {
			warnOnce(
				`The server stopped loading feature details from ${start.origin}: ${reason}. The browser loads them instead.`,
			);
			return undefined;
		};
		const request = new AbortController();
		let hasTimedOut = false;
		const timer = setTimeout(() => {
			hasTimedOut = true;
			request.abort();
		}, TIMEOUT_MS);

		try {
			let target = start;
			for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
				const response = await fetch(target.href, {
					redirect: "manual",
					signal: signal
						? AbortSignal.any([request.signal, signal])
						: request.signal,
				});
				const location = REDIRECT_STATUS.has(response.status)
					? response.headers.get("Location")
					: null;
				if (location === null) {
					if (!response.ok) {
						throw new Error(`HTTP ${response.status}`);
					}
					return (
						(await readText(response)) ??
						stop(`more than ${MAX_BYTES} bytes`)
					);
				}
				const next = parseUrl(location, target);
				if (!next) {
					return stop("a redirect to an invalid address");
				}
				if (!isAllowed(next)) {
					return undefined;
				}
				// Otherwise an unread body keeps its connection open until the end.
				response.body?.cancel().catch(() => {});
				target = next;
			}
			return stop(`more than ${MAX_REDIRECTS} redirects`);
		} catch (error) {
			if (signal?.aborted) {
				return undefined;
			}
			if (hasTimedOut) {
				return stop(`no complete response after ${TIMEOUT_MS} ms`);
			}
			throw error;
		} finally {
			clearTimeout(timer);
			// Closes the connections of responses that were not read to the end.
			request.abort();
		}
	}

	return (url, signal) => {
		if (signal?.aborted) {
			return undefined;
		}
		const target = resolveDetailsUrl(url, getBaseUrl());
		if (!target) {
			warnOnce(
				"The server can only load feature details from addresses that start with https:// or, if createOptions.baseUrl is set, with /. The browser loads the others.",
			);
			return undefined;
		}
		return isAllowed(target) ? () => load(target, signal) : undefined;
	};
}

export function createServerThunkArgument(
	createOptions: Pick<HeadlessCreateOptions, "baseUrl" | "runtimeScope"> &
		DetailsUrlOptions,
	getRenderSignal?: ServerThunkArgument["getRenderSignal"],
): ServerThunkArgument {
	const {baseUrl, runtimeScope} = createOptions;
	return {
		loadDetailsOnServer: createServerDetailsLoader(
			// Prefer the settings of this instance, because the shared `siteConfig`
			// can belong to another request by the time the details load.
			() => baseUrl ?? (runtimeScope?.siteConfig ?? siteConfig).baseUrl,
			createOptions,
		),
		getRenderSignal,
	};
}

/** `undefined` in browsers, which load details without these limits. */
export function getServerThunkArgument(
	extraArgument: unknown,
): ServerThunkArgument | undefined {
	const {loadDetailsOnServer, getRenderSignal} = (extraArgument ??
		{}) as Partial<ServerThunkArgument>;
	if (loadDetailsOnServer) {
		return {loadDetailsOnServer, getRenderSignal};
	}
	return typeof window === "undefined"
		? createServerThunkArgument({})
		: undefined;
}
