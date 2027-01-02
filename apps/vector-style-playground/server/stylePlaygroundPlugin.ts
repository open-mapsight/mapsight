import type {IncomingMessage, ServerResponse} from "node:http";

import type {Plugin, ViteDevServer} from "vite";

import {
	COMPILE_ENDPOINT,
	type CompileSuccess,
	type CompiledStyle,
	MODULE_ID_PREFIX,
	moduleUrl,
} from "../src/lib/protocol.ts";
import {createStyleCompiler} from "./styleCompiler.ts";

/** Revisions whose generated modules stay importable. */
const KEPT_REVISIONS = 20;
const MAX_BODY_BYTES = 512 * 1024;

export type StylePlaygroundPluginOptions = {
	/** Directory of the edited stylesheet; Sass may only load files inside it. */
	fixturesDir: string;
	/** File name of the edited stylesheet inside `fixturesDir`. */
	sourceName?: string;
};

class RequestError extends Error {
	status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

/**
 * Only the page of the playground may compile. The browser sends requests of
 * other sites, too, even if these sites cannot read the response.
 */
function checkRequest(
	{method, headers}: IncomingMessage,
	server: ViteDevServer,
) {
	if (method !== "POST") {
		throw new RequestError(405, "POST only");
	}
	const origins = (server.resolvedUrls?.local ?? []).map(
		(url) => new URL(url).origin,
	);
	if (!headers.origin || !origins.includes(headers.origin)) {
		throw new RequestError(
			403,
			`Only the playground at ${origins.join(" or ")} can compile styles`,
		);
	}
	const mediaType = headers["content-type"]?.split(";")[0]?.trim();
	if (mediaType !== "application/json") {
		throw new RequestError(415, "Expected application/json");
	}
}

async function readSource(request: IncomingMessage) {
	let size = 0;
	const chunks: Buffer[] = [];
	for await (const chunk of request as AsyncIterable<Buffer>) {
		size += chunk.length;
		if (size <= MAX_BODY_BYTES) {
			chunks.push(chunk);
		}
	}
	if (size > MAX_BODY_BYTES) {
		throw new RequestError(
			413,
			`The style is larger than ${MAX_BODY_BYTES / 1024} KiB`,
		);
	}
	let source: unknown;
	try {
		({source} = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
			source?: unknown;
		});
	} catch {
		// Not JSON, so there is no source.
	}
	if (typeof source !== "string") {
		throw new RequestError(400, "Expected {source: string}");
	}
	return source;
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
	response.statusCode = status;
	response.setHeader("Content-Type", "application/json; charset=utf-8");
	response.setHeader("Cache-Control", "no-store");
	response.end(JSON.stringify(body));
}

/**
 * Dev-server plugin of the playground: compiles the edited SCSS with Sass
 * source maps and the vector style compiler (production and diagnostics
 * output), and serves each revision's generated modules through Vite so
 * their OpenLayers imports resolve like in an application.
 */
export function stylePlaygroundPlugin({
	fixturesDir,
	sourceName = "playground.scss",
}: StylePlaygroundPluginOptions): Plugin {
	const compiler = createStyleCompiler({fixturesDir, sourceName});
	const modules = new Map<string, string>();
	let revision = 0;

	function publish(style: CompiledStyle): CompileSuccess {
		revision += 1;
		modules.set(`${revision}/production.js`, style.production);
		modules.set(`${revision}/diagnostics.js`, style.diagnostics);
		modules.delete(`${revision - KEPT_REVISIONS}/production.js`);
		modules.delete(`${revision - KEPT_REVISIONS}/diagnostics.js`);
		return {
			...style,
			revision,
			sourceName,
			productionUrl: moduleUrl(revision, "production"),
			diagnosticsUrl: moduleUrl(revision, "diagnostics"),
		};
	}

	return {
		name: "mapsight-vector-style-playground",
		apply: "serve",
		resolveId(id) {
			return id.startsWith(MODULE_ID_PREFIX) ? id : undefined;
		},
		load(id) {
			if (!id.startsWith(MODULE_ID_PREFIX)) {
				return undefined;
			}
			const code = modules.get(id.slice(MODULE_ID_PREFIX.length));
			if (code === undefined) {
				throw new Error(`Unknown or expired style module ${id}`);
			}
			return code;
		},
		configureServer(server) {
			server.httpServer?.once("close", () => void compiler.close());

			async function respond(
				request: IncomingMessage,
				response: ServerResponse,
			) {
				const closed = new AbortController();
				response.once("close", () => closed.abort());
				try {
					checkRequest(request, server);
					const result = await compiler.compile(
						await readSource(request),
						closed.signal,
					);
					sendJson(
						response,
						200,
						result.ok ? publish(result) : result,
					);
				} catch (error) {
					sendJson(
						response,
						error instanceof RequestError ? error.status : 500,
						{
							error:
								error instanceof Error
									? error.message
									: String(error),
						},
					);
				}
			}

			server.middlewares.use(
				COMPILE_ENDPOINT,
				(request, response) => void respond(request, response),
			);
		},
	};
}
