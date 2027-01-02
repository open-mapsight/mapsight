#!/usr/bin/env node
/**
 * Generic Mapsight SSR sidecar — Node 24.
 *
 * Env:
 *   MAPSIGHT_SSR_HOST (default 0.0.0.0)
 *   MAPSIGHT_SSR_PORT (default 4123)
 *   MAPSIGHT_SSR_MODULE — ESM module exporting render(body, {signal})
 *     (sync string, Promise<string>, or { html, state? }; this server always awaits)
 *     and optionally renderEnvelope(body, {signal}) → { html, pageMeta, state? },
 *     renderOgImage(body, {signal}) → PNG bytes | null, and purge(urls?)
 *   MAPSIGHT_SSR_RENDER_TIMEOUT_MS (default 75000, 0 for no limit) — answer 504
 *     and abort `signal` if the module takes longer
 *   MAPSIGHT_SSR_AWAIT_TIMEOUT_MS — read by the product module (not this server);
 *     keep the render timeout and the host HTTP timeout above that budget
 *   MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES (default 0 = disabled) — opt-in
 *     bounded in-process Map cache for GET JSON/GeoJSON feature-source fetches
 *   MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS (default 300000) — default and max TTL
 *     when the feature-source cache is enabled
 *   MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES (default 10485760) — max response
 *     body size cached per entry when the feature-source cache is enabled
 *   MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE (default false) — opt-in trimming of
 *     derived featureSources.*.ids and featureSources.*.featuresById indexes
 *     from `/v1/render` HTML and state (requires browser `@mapsight/core` >= 14.3.0)
 *   HTTP_PROXY / HTTPS_PROXY / NO_PROXY — http.setGlobalProxyFromEnv (all fetch)
 *   MAPSIGHT_SSR_HTTP_ORIGINS — comma hosts rewritten https→http (hairpin)
 *
 * Routes:
 *   GET  /health
 *   POST /v1/render  → JSON { v, html, state, pageMeta, meta }
 *   POST /v1/og      → image/png of the request's place, 404 without a card
 *   POST /v1/purge   → JSON string[] of deleted cache keys
 *   POST /purge      → JSON string[] of deleted cache keys (alias of /v1/purge)
 */
import fs from "node:fs";
import http from "node:http";
import type {IncomingMessage, ServerResponse} from "node:http";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

import {
	parseTrimDehydratedState,
	trimNormalizedRenderResult,
} from "./dehydrated-state.ts";
import {
	type FeatureSourceFetchCache,
	type FeatureSourceFetchCacheOptions,
	createFeatureSourceFetchCache,
	featureCacheOptionsFromEnv,
	installFeatureSourceFetchCache,
} from "./feature-source-cache.ts";
import {
	installEnvHttpProxyDispatcher,
	installHttpsOriginRewrite,
	redactProxyUrl,
} from "./proxy.ts";
import {type PurgeFn, parsePurgeUrls, runPurge} from "./purge.ts";
import type {SsrEnvelope, SsrRenderContext, SsrRequestBody} from "./render.ts";
import {
	type SsrRenderResult,
	type SsrV1Error,
	type SsrV1ErrorCode,
	type SsrV1Success,
	normalizeRenderResult,
} from "./v1.ts";

export type SsrSidecarOptions = {
	host?: string;
	port?: number;
	modulePath?: string;
	handleSignals?: boolean;
	shutdownTimeoutMs?: number;
	/** Overrides `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`; 0 for no limit. */
	renderTimeoutMs?: number;
	/**
	 * Opt-in bounded in-process Map cache for feature-source HTTP fetches.
	 * Overrides `MAPSIGHT_SSR_FEATURE_CACHE_*` when set; defaults to off.
	 */
	featureSourceCache?: boolean | FeatureSourceFetchCacheOptions;
	/**
	 * Opt-in trimming of derived `featureSources.*.ids` and `featuresById`
	 * from dehydrated state and HTML fragments. Requires browser
	 * `@mapsight/core` >= 14.3.0. Defaults to off.
	 */
	trimDehydratedState?: boolean;
};

export type SsrSidecarListen = {
	server: http.Server;
	host: string;
	port: number;
	modulePath: string;
	featureSourceCache?: FeatureSourceFetchCache;
	close: (timeoutMs?: number) => Promise<void>;
};

export type ShutdownSignalOptions = {
	timeoutMs?: number;
	signals?: readonly NodeJS.Signals[];
	onError?: (error: unknown) => void;
	onExit?: (code: number) => void;
};

type RenderFn = (
	body: SsrRequestBody,
	context: SsrRenderContext,
) => SsrRenderResult | Promise<SsrRenderResult>;

type RenderEnvelopeFn = (
	body: SsrRequestBody,
	context: SsrRenderContext,
) => SsrEnvelope | Promise<SsrEnvelope>;

type RenderOgImageFn = (
	body: SsrRequestBody,
	context: SsrRenderContext,
) => Uint8Array | null | Promise<Uint8Array | null>;

const maxBodyBytes = 256 * 1024;
const defaultPort = 4123;
const maxPort = 65535;
const defaultShutdownTimeoutMs = 10_000;
/** Longer than `renderAsync()` of `@mapsight/ui` waits for data by default. */
const defaultRenderTimeoutMs = 75_000;
/** `setTimeout` runs longer delays at once. */
const maxRenderTimeoutMs = 2 ** 31 - 1;

export function parseSsrPort(value: number | string | undefined): number {
	if (value === undefined) {
		return defaultPort;
	}
	if (typeof value === "number") {
		if (!Number.isInteger(value) || value < 0 || value > maxPort) {
			throw new Error(
				`Invalid MAPSIGHT_SSR_PORT "${String(value)}": expected an integer between 0 and ${maxPort}`,
			);
		}
		return value;
	}
	const trimmed = value.trim();
	if (!/^\d+$/.test(trimmed)) {
		throw new Error(
			`Invalid MAPSIGHT_SSR_PORT "${value}": expected an integer between 0 and ${maxPort}`,
		);
	}
	const parsed = Number(trimmed);
	if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > maxPort) {
		throw new Error(
			`Invalid MAPSIGHT_SSR_PORT "${value}": expected an integer between 0 and ${maxPort}`,
		);
	}
	return parsed;
}

export function parseRenderTimeoutMs(
	value: number | string | undefined,
): number {
	const text = String(value ?? "").trim();
	if (text === "") {
		return defaultRenderTimeoutMs;
	}
	const parsed = /^\d+$/.test(text) ? Number(text) : Number.NaN;
	if (!(parsed <= maxRenderTimeoutMs)) {
		throw new Error(
			`Invalid MAPSIGHT_SSR_RENDER_TIMEOUT_MS "${text}": expected an integer between 0 and ${maxRenderTimeoutMs}`,
		);
	}
	return parsed;
}

/**
 * Rejects with RENDER_TIMEOUT after `timeoutMs` and aborts the signal, so that
 * the module can stop work whose result nobody gets any more.
 */
async function runWithTimeout<T>(
	timeoutMs: number,
	run: (context: SsrRenderContext) => T | Promise<T>,
): Promise<T> {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		if (timeoutMs === 0) {
			return;
		}
		timer = setTimeout(() => {
			const error = Object.assign(
				new Error(`no result after ${timeoutMs} ms`),
				{ssrCode: "RENDER_TIMEOUT" as const},
			);
			reject(error);
			controller.abort(error);
		}, timeoutMs);
		// The process may exit while a module never answers.
		timer.unref();
	});
	try {
		return await Promise.race([timeout, run({signal: controller.signal})]);
	} finally {
		clearTimeout(timer);
	}
}

export function defaultRenderModulePath(): string {
	return fileURLToPath(new URL("./render.js", import.meta.url));
}

function resolveFeatureCache(
	option: SsrSidecarOptions["featureSourceCache"],
): FeatureSourceFetchCache | undefined {
	if (option === false) {
		return undefined;
	}
	if (option === true) {
		return createFeatureSourceFetchCache();
	}
	if (option !== undefined) {
		return createFeatureSourceFetchCache(option);
	}
	const envOptions = featureCacheOptionsFromEnv();
	return envOptions ? createFeatureSourceFetchCache(envOptions) : undefined;
}

export async function startSsrSidecar(
	options: SsrSidecarOptions = {},
): Promise<SsrSidecarListen> {
	const host = options.host ?? process.env.MAPSIGHT_SSR_HOST ?? "0.0.0.0";
	const port = parseSsrPort(options.port ?? process.env.MAPSIGHT_SSR_PORT);
	const shutdownTimeoutMs =
		options.shutdownTimeoutMs ?? defaultShutdownTimeoutMs;
	if (
		typeof shutdownTimeoutMs !== "number" ||
		!Number.isFinite(shutdownTimeoutMs) ||
		shutdownTimeoutMs < 0
	) {
		throw new Error(
			`Invalid shutdownTimeoutMs "${String(shutdownTimeoutMs)}": expected a non-negative finite number`,
		);
	}
	const renderTimeoutMs = parseRenderTimeoutMs(
		options.renderTimeoutMs ?? process.env.MAPSIGHT_SSR_RENDER_TIMEOUT_MS,
	);
	const trimDehydratedStateEnabled = parseTrimDehydratedState(
		options.trimDehydratedState ??
			process.env.MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE,
	);
	const featureCache = resolveFeatureCache(options.featureSourceCache);
	const modulePath =
		options.modulePath ??
		process.env.MAPSIGHT_SSR_MODULE ??
		defaultRenderModulePath();
	const proxyUrl = installEnvHttpProxyDispatcher();
	const httpOrigins = installHttpsOriginRewrite();
	const uninstallFeatureCache = featureCache
		? installFeatureSourceFetchCache(featureCache)
		: undefined;

	let loaded: {
		render?: RenderFn;
		renderEnvelope?: RenderEnvelopeFn;
		renderOgImage?: RenderOgImageFn;
		purge?: PurgeFn;
	};
	try {
		loaded = (await import(pathToFileURL(modulePath).href)) as {
			render?: RenderFn;
			renderEnvelope?: RenderEnvelopeFn;
			renderOgImage?: RenderOgImageFn;
			purge?: PurgeFn;
		};
	} catch (error) {
		uninstallFeatureCache?.();
		throw error;
	}
	const loadedRender = loaded.render;
	if (typeof loadedRender !== "function") {
		uninstallFeatureCache?.();
		throw new Error(
			`MAPSIGHT_SSR_MODULE must export render(): ${modulePath}`,
		);
	}
	const render: RenderFn = loadedRender;
	const loadedEnvelope = loaded.renderEnvelope;
	const renderEnvelope: RenderEnvelopeFn | undefined =
		typeof loadedEnvelope === "function" ? loadedEnvelope : undefined;
	if (renderEnvelope === undefined) {
		console.warn(
			"ssr: MAPSIGHT_SSR_MODULE has no renderEnvelope(); pageMeta stays null",
		);
	}
	const loadedOgImage = loaded.renderOgImage;
	const renderOgImage: RenderOgImageFn | undefined =
		typeof loadedOgImage === "function" ? loadedOgImage : undefined;
	if (renderOgImage === undefined) {
		console.warn(
			"ssr: MAPSIGHT_SSR_MODULE has no renderOgImage(); POST /v1/og answers 404",
		);
	}
	const loadedPurge = loaded.purge;
	const modulePurge: PurgeFn | undefined =
		typeof loadedPurge === "function" ? loadedPurge : undefined;

	async function loadEnvelope(
		body: SsrRequestBody,
		context: SsrRenderContext,
	): Promise<SsrEnvelope> {
		if (renderEnvelope !== undefined) {
			const envelope = await renderEnvelope(body, context);
			if (!isJsonObject(envelope)) {
				throw Object.assign(
					new Error("renderEnvelope() must return an object"),
					{statusCode: 500, ssrCode: "RENDER_FAILED" as const},
				);
			}
			const result: SsrEnvelope = {
				html: envelope.html,
				pageMeta: envelope.pageMeta ?? null,
			};
			if ("state" in envelope && envelope.state !== undefined) {
				result.state = envelope.state;
			}
			return result;
		}
		const rendered = await render(body, context);
		if (typeof rendered === "string") {
			return {html: rendered, pageMeta: null};
		}
		if (rendered !== null && typeof rendered === "object") {
			const result: SsrEnvelope = {
				html: rendered.html,
				pageMeta: null,
			};
			if ("state" in rendered && rendered.state !== undefined) {
				result.state = rendered.state;
			}
			return result;
		}
		throw Object.assign(new Error("render() returned empty"), {
			statusCode: 500,
			ssrCode: "RENDER_FAILED" as const,
		});
	}

	async function handlePurge(
		req: IncomingMessage,
		res: ServerResponse,
	): Promise<void> {
		let requestId: string | undefined;
		try {
			requestId = readRequestToken(
				headerValue(req, "x-request-id"),
				"X-Request-Id",
			);
			const raw = await readBody(req, maxBodyBytes);
			const urls = parsePurgeUrls(raw);
			const sidecarDeleted = featureCache
				? featureCache.purge(urls, httpOrigins)
				: [];
			let moduleDeleted: string[];
			if (modulePurge !== undefined) {
				moduleDeleted = await runPurge(modulePurge, urls);
			} else {
				if (featureCache === undefined) {
					console.warn(
						"ssr: MAPSIGHT_SSR_MODULE has no purge(); POST /purge is a no-op",
					);
				}
				moduleDeleted = [];
			}
			const deleted = [...new Set([...sidecarDeleted, ...moduleDeleted])];
			const serialized = JSON.stringify(deleted);
			res.writeHead(200, {
				"Content-Type": "application/json; charset=utf-8",
				...(requestId ? {"X-Request-Id": requestId} : {}),
			});
			res.end(serialized);
		} catch (error) {
			const {status, code, message} = classifyError(error);
			writeV1Error(res, status, code, message, requestId, error);
		}
	}

	async function handleV1(
		req: IncomingMessage,
		res: ServerResponse,
	): Promise<void> {
		const started = performance.now();
		let requestId: string | undefined;
		try {
			requestId = readRequestToken(
				headerValue(req, "x-request-id"),
				"X-Request-Id",
			);
			const assetVersion = readRequestToken(
				headerValue(req, "x-mapsight-asset-version"),
				"X-Mapsight-Asset-Version",
			);
			const raw = await readBody(req, maxBodyBytes);
			let parsed: unknown;
			try {
				parsed = JSON.parse(raw);
			} catch {
				writeV1Error(res, 400, "VALIDATION", "invalid JSON", requestId);
				return;
			}
			if (!isJsonObject(parsed)) {
				writeV1Error(
					res,
					400,
					"VALIDATION",
					"render request must be a JSON object",
					requestId,
				);
				return;
			}
			const body = parsed as SsrRequestBody;
			const bodyRequestId = readRequestToken(body.requestId, "requestId");
			if (bodyRequestId !== undefined) {
				requestId = bodyRequestId;
			} else if (requestId !== undefined) {
				body.requestId = requestId;
			}
			const bodyAssetVersion = readRequestToken(
				body.assetVersion,
				"assetVersion",
			);
			if (assetVersion && bodyAssetVersion === undefined) {
				body.assetVersion = assetVersion;
			}
			const envelope = await runWithTimeout(renderTimeoutMs, (context) =>
				loadEnvelope(body, context),
			);
			const normalized = normalizeRenderResult(envelope, body);
			const {html, state} = trimDehydratedStateEnabled
				? trimNormalizedRenderResult(
						normalized,
						envelope.state === undefined,
					)
				: normalized;
			const payload: SsrV1Success = {
				v: 1,
				html,
				state,
				pageMeta: envelope.pageMeta,
				meta: {
					preset: body.preset,
					renderMs: Math.round(performance.now() - started),
					requestId,
					assetVersion: body.assetVersion ?? assetVersion,
				},
			};
			const serialized = JSON.stringify(payload);
			res.writeHead(200, {
				"Content-Type": "application/json; charset=utf-8",
				...(payload.meta.requestId
					? {"X-Request-Id": payload.meta.requestId}
					: {}),
			});
			res.end(serialized);
		} catch (error) {
			const {status, code, message} = classifyError(error);
			writeV1Error(res, status, code, message, requestId, error);
		}
	}

	async function handleOgImage(
		req: IncomingMessage,
		res: ServerResponse,
	): Promise<void> {
		let requestId: string | undefined;
		try {
			requestId = readRequestToken(
				headerValue(req, "x-request-id"),
				"X-Request-Id",
			);
			const assetVersion = readRequestToken(
				headerValue(req, "x-mapsight-asset-version"),
				"X-Mapsight-Asset-Version",
			);
			const raw = await readBody(req, maxBodyBytes);
			let parsed: unknown;
			try {
				parsed = JSON.parse(raw);
			} catch {
				writeV1Error(res, 400, "VALIDATION", "invalid JSON", requestId);
				return;
			}
			if (!isJsonObject(parsed)) {
				writeV1Error(
					res,
					400,
					"VALIDATION",
					"render request must be a JSON object",
					requestId,
				);
				return;
			}
			const body = parsed as SsrRequestBody;
			const bodyRequestId = readRequestToken(body.requestId, "requestId");
			if (bodyRequestId !== undefined) {
				requestId = bodyRequestId;
			} else if (requestId !== undefined) {
				body.requestId = requestId;
			}
			const bodyAssetVersion = readRequestToken(
				body.assetVersion,
				"assetVersion",
			);
			if (assetVersion && bodyAssetVersion === undefined) {
				body.assetVersion = assetVersion;
			}
			const png =
				renderOgImage === undefined
					? null
					: await runWithTimeout(renderTimeoutMs, (context) =>
							renderOgImage(body, context),
						);
			if (png === null || png.byteLength === 0) {
				writeV1Error(
					res,
					404,
					"NOT_FOUND",
					renderOgImage === undefined
						? "module has no renderOgImage()"
						: "no og image for this request",
					requestId,
				);
				return;
			}
			res.writeHead(200, {
				"Content-Type": "image/png",
				"Content-Length": png.byteLength,
				...(requestId ? {"X-Request-Id": requestId} : {}),
			});
			res.end(Buffer.from(png.buffer, png.byteOffset, png.byteLength));
		} catch (error) {
			const {status, code, message} = classifyError(error);
			writeV1Error(res, status, code, message, requestId, error);
		}
	}

	const activeResponses = new Set<ServerResponse>();
	const server = http.createServer((req, res) => {
		activeResponses.add(res);
		const untrack = () => {
			activeResponses.delete(res);
		};
		res.once("finish", untrack);
		res.once("close", untrack);
		void handleRequest(req, res);
	});

	async function handleRequest(
		req: IncomingMessage,
		res: ServerResponse,
	): Promise<void> {
		const url = req.url ?? "";
		if (req.method === "GET" && url === "/health") {
			res.writeHead(200, {"Content-Type": "text/plain; charset=utf-8"});
			res.end("ok");
			return;
		}

		if (req.method === "POST" && url === "/v1/render") {
			await handleV1(req, res);
			return;
		}

		if (req.method === "POST" && url === "/v1/og") {
			await handleOgImage(req, res);
			return;
		}

		if (
			req.method === "POST" &&
			(url === "/purge" || url === "/v1/purge")
		) {
			await handlePurge(req, res);
			return;
		}

		res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"});
		res.end("not found");
	}

	try {
		await listen(server, port, host);
	} catch (error) {
		uninstallFeatureCache?.();
		throw error;
	}
	const address = server.address();
	if (address === null || typeof address === "string") {
		uninstallFeatureCache?.();
		server.close();
		throw new Error("ssr sidecar failed to bind a TCP port");
	}

	const closeServer = createGracefulClose(
		server,
		activeResponses,
		shutdownTimeoutMs,
	);
	const close = async (timeoutMs?: number): Promise<void> => {
		try {
			await closeServer(timeoutMs);
		} finally {
			uninstallFeatureCache?.();
		}
	};
	const startedListen: SsrSidecarListen = {
		server,
		host,
		port: address.port,
		modulePath,
		...(featureCache ? {featureSourceCache: featureCache} : {}),
		close,
	};
	if (options.handleSignals) {
		installShutdownHandlers(startedListen, {timeoutMs: shutdownTimeoutMs});
	}

	console.log(
		`mapsight ssr listening on http://${host}:${address.port} module=${modulePath}` +
			(proxyUrl === undefined
				? ""
				: ` proxy=${redactProxyUrl(proxyUrl)}`) +
			(httpOrigins.length === 0
				? ""
				: ` httpOrigins=${httpOrigins.join(",")}`) +
			(featureCache === undefined
				? ""
				: ` featureCache=maxEntries:${featureCache.stats().maxEntries}`) +
			(trimDehydratedStateEnabled ? " trimDehydratedState=true" : ""),
	);

	return startedListen;
}

function createGracefulClose(
	server: http.Server,
	activeResponses: ReadonlySet<ServerResponse>,
	defaultTimeoutMs: number,
): (timeoutMs?: number) => Promise<void> {
	let closingPromise: Promise<void> | undefined;

	return (timeoutMs: number = defaultTimeoutMs): Promise<void> => {
		if (closingPromise !== undefined) {
			return closingPromise;
		}
		if (!server.listening) {
			closingPromise = Promise.resolve();
			return closingPromise;
		}
		closingPromise = new Promise<void>((resolve, reject) => {
			let settled = false;
			const timer = setTimeout(() => {
				server.closeAllConnections();
			}, timeoutMs);
			timer.unref();

			for (const res of activeResponses) {
				if (!res.headersSent) {
					res.setHeader("Connection", "close");
				}
				res.once("finish", () => {
					server.closeIdleConnections();
				});
			}

			server.close((error) => {
				clearTimeout(timer);
				if (settled) {
					return;
				}
				settled = true;
				if (
					error &&
					(error as NodeJS.ErrnoException).code !==
						"ERR_SERVER_NOT_RUNNING"
				) {
					reject(error);
					return;
				}
				resolve();
			});
			server.closeIdleConnections();
		});
		return closingPromise;
	};
}

export function installShutdownHandlers(
	listenResult: Pick<SsrSidecarListen, "server" | "close">,
	options: ShutdownSignalOptions = {},
): () => void {
	const signals = options.signals ?? (["SIGTERM", "SIGINT"] as const);
	const timeoutMs = options.timeoutMs ?? defaultShutdownTimeoutMs;
	let shuttingDown = false;
	let exited = false;

	const cleanup = (): void => {
		for (const signal of signals) {
			process.removeListener(signal, onSignal);
		}
		listenResult.server.removeListener("close", onServerClose);
	};

	const onServerClose = (): void => {
		if (!shuttingDown) {
			cleanup();
		}
	};

	const finishExit = (code: number): void => {
		if (exited) {
			return;
		}
		exited = true;
		options.onExit?.(code);
	};

	const onSignal = (signal: NodeJS.Signals): void => {
		if (shuttingDown) {
			// Ignore duplicate shutdown signals while draining active connections.
			return;
		}
		shuttingDown = true;
		console.log(`mapsight ssr received ${signal}, shutting down`);

		let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
		if (options.onExit !== undefined) {
			// Small margin past timeoutMs lets closeAllConnections() finish server.close()
			// while still guaranteeing a hard exit if close() never settles.
			deadlineTimer = setTimeout(() => {
				console.error(
					`mapsight ssr shutdown exceeded ${timeoutMs}ms, forcing exit`,
				);
				cleanup();
				finishExit(1);
			}, timeoutMs + 50);
			deadlineTimer.unref();
		}

		let exitCode = 0;
		void listenResult
			.close(timeoutMs)
			.catch((error: unknown) => {
				exitCode = 1;
				if (options.onError) {
					options.onError(error);
					return;
				}
				console.error("mapsight ssr shutdown error:", error);
				process.exitCode = 1;
			})
			.finally(() => {
				if (deadlineTimer !== undefined) {
					clearTimeout(deadlineTimer);
				}
				cleanup();
				finishExit(exitCode);
			});
	};

	for (const signal of signals) {
		process.on(signal, onSignal);
	}
	listenResult.server.once("close", onServerClose);

	return cleanup;
}

function writeV1Error(
	res: ServerResponse,
	status: number,
	code: SsrV1ErrorCode,
	message: string,
	requestId?: string,
	cause?: unknown,
): void {
	const payload: SsrV1Error = {v: 1, error: {code, message}};
	const serialized = JSON.stringify(payload);
	if (code !== "NOT_FOUND") {
		const details = [
			...(requestId ? [`requestId=${requestId}`] : []),
			// The client only learns that rendering failed.
			...(status === 500 && cause !== undefined ? [cause] : []),
		];
		console.error("ssr v1:", code, message, ...details);
	}
	if (res.headersSent || res.writableEnded) {
		res.end();
		return;
	}
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		...(requestId ? {"X-Request-Id": requestId} : {}),
		...(status === 413 ? {Connection: "close"} : {}),
	});
	res.end(serialized);
}

const requestTokenPattern = /^[\x21-\x7e]{1,128}$/;

function readRequestToken(value: unknown, name: string): string | undefined {
	if (value == null) {
		return undefined;
	}
	if (typeof value === "string" && requestTokenPattern.test(value)) {
		return value;
	}
	throw Object.assign(
		new Error(`${name} must be 1-128 printable ASCII characters`),
		{statusCode: 400, ssrCode: "VALIDATION"},
	);
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function classifyError(error: unknown): {
	status: number;
	code: SsrV1ErrorCode;
	message: string;
} {
	const status =
		error && typeof error === "object" && "statusCode" in error
			? Number((error as {statusCode?: number}).statusCode) || 500
			: 500;
	const tagged =
		error && typeof error === "object" && "ssrCode" in error
			? String((error as {ssrCode?: string}).ssrCode)
			: "";
	if (status === 413 || tagged === "BODY_TOO_LARGE") {
		return {status: 413, code: "BODY_TOO_LARGE", message: "body too large"};
	}
	if (status === 400 || tagged === "VALIDATION") {
		const message =
			error instanceof Error ? error.message : "invalid render request";
		return {status: 400, code: "VALIDATION", message};
	}
	if (tagged === "RENDER_TIMEOUT") {
		return {
			status: 504,
			code: "RENDER_TIMEOUT",
			message: "render timed out",
		};
	}
	return {status: 500, code: "RENDER_FAILED", message: "render failed"};
}

function headerValue(req: IncomingMessage, name: string): string | undefined {
	const raw = req.headers[name];
	if (typeof raw === "string" && raw !== "") {
		return raw;
	}
	if (Array.isArray(raw) && raw[0]) {
		return raw[0];
	}
	return undefined;
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > limit) {
				chunks.length = 0;
				reject(
					Object.assign(new Error("body too large"), {
						statusCode: 413,
						ssrCode: "BODY_TOO_LARGE",
					}),
				);
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", reject);
	});
}

function listen(
	server: http.Server,
	port: number,
	host: string,
): Promise<void> {
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, host, () => {
			server.removeListener("error", reject);
			resolve();
		});
	});
}

function resolveRealPath(filePath: string): string {
	try {
		return fs.realpathSync(filePath);
	} catch {
		return path.resolve(filePath);
	}
}

export function isExecutedAsCli(
	argvEntry: string | undefined = process.argv[1],
	moduleUrl: string = import.meta.url,
): boolean {
	if (argvEntry === undefined || argvEntry === "") {
		return false;
	}
	let modulePath: string;
	try {
		modulePath = fileURLToPath(moduleUrl);
	} catch {
		return false;
	}
	return resolveRealPath(argvEntry) === resolveRealPath(modulePath);
}

if (isExecutedAsCli()) {
	const listenResult = await startSsrSidecar();
	installShutdownHandlers(listenResult, {
		onExit: (code) => {
			// eslint-disable-next-line n/no-process-exit -- CLI hard exit after graceful shutdown or deadline
			process.exit(code);
		},
	});
}
