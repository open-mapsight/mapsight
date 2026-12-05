import type {IncomingMessage, ServerResponse} from "node:http";
import path from "node:path";

import type {
	SourceRange,
	StyleDiagnostic,
} from "@mapsight/vector-style-compiler";
import type * as compilerTypes from "@mapsight/vector-style-compiler";
import type * as sassTypes from "@mapsight/vector-style-compiler/sass";
import type {Plugin} from "vite";

import type {CompileResponse} from "../src/lib/protocol.ts";
import {
	COMPILE_ENDPOINT,
	MODULE_ID_PREFIX,
	moduleUrl,
} from "../src/lib/protocol.ts";

type CompilerModule = typeof compilerTypes;
type SassModule = typeof sassTypes;

/** Revisions whose generated modules stay importable. */
const KEPT_REVISIONS = 20;
const MAX_BODY_BYTES = 512 * 1024;

export type StylePlaygroundPluginOptions = {
	/** Directory of the edited stylesheet; Sass may only load files inside it. */
	fixturesDir: string;
	/** File name of the edited stylesheet inside `fixturesDir`. */
	sourceName?: string;
};

// Loaded at runtime from the built package (not bundled into the Vite config),
// so the compiler finds its template next to its own files.
const compilerSpecifier = "@mapsight/vector-style-compiler";
const sassSpecifier = "@mapsight/vector-style-compiler/sass";

function readBody(request: IncomingMessage) {
	return new Promise<string>((resolve, reject) => {
		let size = 0;
		const chunks: Buffer[] = [];
		request.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				reject(new Error("Request body too large"));
				request.destroy();
				return;
			}
			chunks.push(chunk);
		});
		request.on("end", () =>
			resolve(Buffer.concat(chunks).toString("utf8")),
		);
		request.on("error", reject);
	});
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
	response.statusCode = status;
	response.setHeader("Content-Type", "application/json; charset=utf-8");
	response.setHeader("Cache-Control", "no-store");
	response.end(JSON.stringify(body));
}

type SassSpan = {
	url?: URL;
	start: {line: number; column: number};
	end: {line: number; column: number};
};

function sassErrorDiagnostic(
	error: unknown,
	sourceName: string,
): StyleDiagnostic {
	const sassError = error as {sassMessage?: string; span?: SassSpan};
	const span = sassError.span;
	const source: SourceRange | null = span
		? {
				source: span.url
					? path.basename(span.url.pathname)
					: sourceName,
				start: {
					line: span.start.line + 1,
					column: span.start.column + 1,
				},
				end: {line: span.end.line + 1, column: span.end.column + 1},
			}
		: null;
	return {
		code: "compile-error",
		severity: "error",
		message: `Sass: ${sassError.sassMessage ?? String(error)}`,
		group: "default",
		style: null,
		properties: [],
		source,
		related: [],
		ruleIds: [],
	};
}

function compilerErrorDiagnostic(error: unknown): StyleDiagnostic {
	const located = error as {message?: string; source?: SourceRange | null};
	return {
		code: "compile-error",
		severity: "error",
		message: `Compiler: ${located.message ?? String(error)}`,
		group: "default",
		style: null,
		properties: [],
		source: located.source ?? null,
		related: [],
		ruleIds: [],
	};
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
	const modules = new Map<string, string>();
	let revision = 0;
	let loaded: Promise<[CompilerModule, SassModule]> | undefined;
	const load = () =>
		(loaded ??= Promise.all([
			import(compilerSpecifier) as Promise<CompilerModule>,
			import(sassSpecifier) as Promise<SassModule>,
		]));

	async function compile(source: string): Promise<CompileResponse> {
		const [compiler, sass] = await load();
		const started = performance.now();
		let css: string;
		let sourceMap;
		try {
			({css, sourceMap} = sass.compileScssString(
				source,
				path.join(fixturesDir, sourceName),
				{
					sourceMap: true,
					sourceRoot: fixturesDir,
					importRoot: fixturesDir,
				},
			));
		} catch (error) {
			return {
				ok: false,
				stage: "sass",
				error: sassErrorDiagnostic(error, sourceName),
			};
		}
		const sassMs = performance.now() - started;

		let production: string;
		let diagnostics: string;
		const compileStarted = performance.now();
		try {
			production = compiler.default(css);
			diagnostics = compiler.default(css, {diagnostics: true, sourceMap});
		} catch (error) {
			return {
				ok: false,
				stage: "compile",
				error: compilerErrorDiagnostic(error),
			};
		}
		const compileMs = performance.now() - compileStarted;

		revision += 1;
		modules.set(`${revision}/production.js`, production);
		modules.set(`${revision}/diagnostics.js`, diagnostics);
		modules.delete(`${revision - KEPT_REVISIONS}/production.js`);
		modules.delete(`${revision - KEPT_REVISIONS}/diagnostics.js`);

		return {
			ok: true,
			revision,
			sourceName,
			css,
			production,
			diagnostics,
			productionUrl: moduleUrl(revision, "production"),
			diagnosticsUrl: moduleUrl(revision, "diagnostics"),
			timings: {sassMs, compileMs},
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
			server.middlewares.use(COMPILE_ENDPOINT, (request, response) => {
				if (request.method !== "POST") {
					sendJson(response, 405, {error: "POST only"});
					return;
				}
				readBody(request)
					.then((body) => {
						const {source} = JSON.parse(body) as {source?: unknown};
						if (typeof source !== "string") {
							throw new Error("Expected {source: string}");
						}
						return compile(source);
					})
					.then((result) => sendJson(response, 200, result))
					.catch((error: unknown) =>
						sendJson(response, 400, {
							error:
								error instanceof Error
									? error.message
									: String(error),
						}),
					);
			});
		},
	};
}
