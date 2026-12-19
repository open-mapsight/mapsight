import fs from "node:fs/promises";
import type {IncomingMessage, ServerResponse} from "node:http";
import os from "node:os";
import path from "node:path";

import type {
	Alias,
	ConfigEnv,
	Connect,
	IndexHtmlTransformContext,
	Plugin,
	PreviewServer,
	UserConfig,
	ViteDevServer,
} from "vite";
import {afterEach, describe, expect, it, vi} from "vitest";

import {
	type HostEmbedConfig,
	mapsightHostEmbedDevPlugin,
	mapsightHostEmbedPlugin,
	mapsightSnippetHtmlEntryPlugin,
	mapsightSnippetPreviewPlugin,
} from "../src";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop()!;
		await fs.rm(dir, {recursive: true, force: true});
	}
});

async function runWriteBundle(plugin: Plugin): Promise<void> {
	const hook = plugin.writeBundle;
	const handler = typeof hook === "function" ? hook : hook?.handler;
	if (!handler) {
		throw new Error(`Plugin ${plugin.name} has no writeBundle hook`);
	}
	await handler.call({} as never, {} as never, {} as never);
}

async function runConfig(
	plugin: Plugin,
	env: ConfigEnv = {command: "serve", mode: "development"},
): Promise<UserConfig> {
	const hook = plugin.config;
	const handler = typeof hook === "function" ? hook : hook?.handler;
	if (!handler) {
		throw new Error(`Plugin ${plugin.name} has no config hook`);
	}
	const result = await handler.call({} as never, {}, env);
	return result ?? {};
}

async function runTransformIndexHtml(
	plugin: Plugin,
	html: string,
	ctx: Partial<IndexHtmlTransformContext> = {},
): Promise<string> {
	const hook = plugin.transformIndexHtml;
	const handler = typeof hook === "function" ? hook : hook?.handler;
	if (!handler) {
		throw new Error(`Plugin ${plugin.name} has no transformIndexHtml hook`);
	}
	const result = await handler.call({} as never, html, {
		path: "/index.html",
		filename: "/app/index.html",
		...ctx,
	});
	if (typeof result !== "string") {
		throw new Error("Expected string HTML transform result");
	}
	return result;
}

function captureMiddlewares(
	plugin: Plugin,
	target: "dev" | "preview",
): Connect.NextHandleFunction[] {
	const middlewares: Connect.NextHandleFunction[] = [];
	const mockServer = {
		middlewares: {
			use(fn: Connect.NextHandleFunction) {
				middlewares.push(fn);
			},
		},
	};
	const hook =
		target === "dev"
			? plugin.configureServer
			: plugin.configurePreviewServer;
	const handler = typeof hook === "function" ? hook : hook?.handler;
	if (!handler) {
		throw new Error(`Plugin ${plugin.name} has no ${target} server hook`);
	}
	if (target === "dev") {
		void (handler as (server: ViteDevServer) => void)(
			mockServer as unknown as ViteDevServer,
		);
	} else {
		void (handler as (server: PreviewServer) => void)(
			mockServer as unknown as PreviewServer,
		);
	}
	return middlewares;
}

function createMockResponse() {
	const headers = new Map<string, string>();
	let body = "";
	let ended = false;
	let resolveEnd: (() => void) | undefined;
	const done = new Promise<void>((resolve) => {
		resolveEnd = resolve;
	});

	const res = {
		statusCode: 0,
		setHeader(name: string, value: string) {
			headers.set(name.toLowerCase(), value);
		},
		end(chunk?: string) {
			if (chunk !== undefined) {
				body += chunk;
			}
			ended = true;
			resolveEnd?.();
		},
	};

	return {
		res: res as unknown as ServerResponse,
		done,
		getStatusCode: () => res.statusCode,
		getHeader: (name: string) => headers.get(name.toLowerCase()),
		getBody: () => body,
		isEnded: () => ended,
	};
}

async function setupHostAppFixture(
	appRoot: string,
	options: {
		withImg?: boolean;
		withData?: boolean;
		outDir?: string;
		embedEntries?: string[];
		cssContent?: string;
	} = {},
): Promise<void> {
	const outDir = path.join(appRoot, options.outDir ?? "dist/mapsight-assets");
	const assetsDir = path.join(outDir, "assets");
	await fs.mkdir(assetsDir, {recursive: true});

	await fs.writeFile(
		path.join(assetsDir, "mapsight-host-abc12345.css"),
		options.cssContent ??
			'.a{background:url("/img/pin.svg")}.b{background:url(/img/arrow.svg)}',
		"utf8",
	);

	for (const entry of options.embedEntries ?? ["embed", "simpleMap"]) {
		await fs.writeFile(
			path.join(assetsDir, `${entry}.js`),
			entry === "embed"
				? "export default function browserEmbed() {}\n"
				: `export function ${entry}() {}\n`,
			"utf8",
		);
	}

	await fs.writeFile(
		path.join(appRoot, "index.html"),
		`<!doctype html>
<html>
<body>
<!-- mapsight:snippet:start -->
<link rel="stylesheet" href="/mapsight-assets/assets/mapsight.css">
<div id="demo"></div>
<!-- mapsight:dev-only --><p>dev only</p><!-- /mapsight:dev-only -->
<script type="module">
import browserEmbed from "/mapsight-assets/assets/embed.js";
const imagesUrl = "/mapsight-assets/img/"; <!-- mapsight:cms:replace imagesUrl -->
browserEmbed(imagesUrl);
</script>
<!-- mapsight:snippet:end -->
</body>
</html>`,
		"utf8",
	);

	if (options.withImg) {
		await fs.mkdir(path.join(appRoot, "public", "img", "icons"), {
			recursive: true,
		});
		await fs.writeFile(
			path.join(appRoot, "public", "img", "icons", "pin.svg"),
			"<svg/>",
			"utf8",
		);
	}

	if (options.withData) {
		await fs.mkdir(path.join(appRoot, "public", "data"), {recursive: true});
		await fs.writeFile(
			path.join(appRoot, "public", "data", "demo.geojson"),
			'{"type":"FeatureCollection","features":[]}',
			"utf8",
		);
	}
}

describe("mapsightHostEmbedPlugin", () => {
	it("copies img/data, finalizes wrappers, rewrites CSS URLs, extracts snippets, and writes .htaccess", async () => {
		const appRoot = await makeTempDir("mapsight-plugin-full-");
		await setupHostAppFixture(appRoot, {withImg: true, withData: true});

		const config: HostEmbedConfig = {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			appStylesheetPrefix: "mapsight-host",
			embedTypeEntries: {
				simpleMap: "entries/simpleMap.ts",
			},
			snippetsReadmeExtra: "## Custom notes\nExtra deployment info.",
			snippetSources: [
				{
					name: "simple",
					file: "index.html",
					description: "Simple map snippet",
				},
			],
		};

		const plugin = mapsightHostEmbedPlugin(appRoot, config);
		expect(plugin.name).toBe("mapsight-host-embed");
		expect(plugin.apply).toBe("build");

		await runWriteBundle(plugin);

		const outDir = path.join(appRoot, "dist/mapsight-assets");
		const assetsDir = path.join(outDir, "assets");
		const snippetsDir = path.join(appRoot, "dist/snippets");

		// Static assets copied
		await expect(
			fs.readFile(path.join(outDir, "img/icons/pin.svg"), "utf8"),
		).resolves.toBe("<svg/>");
		await expect(
			fs.readFile(path.join(outDir, "data/demo.geojson"), "utf8"),
		).resolves.toBe('{"type":"FeatureCollection","features":[]}');

		// CSS finalized & quoted/unquoted /img/ URLs rewritten
		await expect(
			fs.readFile(path.join(assetsDir, "mapsight.css"), "utf8"),
		).resolves.toBe('@import "./mapsight-host-abc12345.css";\n');
		await expect(
			fs.readFile(
				path.join(assetsDir, "mapsight-host-abc12345.css"),
				"utf8",
			),
		).resolves.toBe(
			'.a{background:url("/mapsight-assets/img/pin.svg")}.b{background:url(/mapsight-assets/img/arrow.svg)}',
		);

		// JS entry wrappers finalized
		const assetFiles = await fs.readdir(assetsDir);
		const hashedEmbed = assetFiles.find((name) =>
			/^embed-[a-zA-Z0-9_-]{8}\.js$/.test(name),
		);
		const hashedSimpleMap = assetFiles.find((name) =>
			/^simpleMap-[a-zA-Z0-9_-]{8}\.js$/.test(name),
		);
		expect(hashedEmbed).toBeDefined();
		expect(hashedSimpleMap).toBeDefined();
		await expect(
			fs.readFile(path.join(assetsDir, "embed.js"), "utf8"),
		).resolves.toContain(`export {default} from "./${hashedEmbed}";`);
		await expect(
			fs.readFile(path.join(assetsDir, "simpleMap.js"), "utf8"),
		).resolves.toBe(`export * from "./${hashedSimpleMap}";\n`);

		// Snippets & README extracted cleanly
		const snippet = await fs.readFile(
			path.join(snippetsDir, "simple.html"),
			"utf8",
		);
		expect(snippet).toContain("Simple map snippet");
		expect(snippet).toContain('<div id="demo"></div>');
		expect(snippet).not.toContain("dev only");
		expect(snippet).toContain("// mapsight:cms:replace imagesUrl");

		const readme = await fs.readFile(
			path.join(snippetsDir, "README.md"),
			"utf8",
		);
		expect(readme).toContain("## Custom notes");

		// .htaccess emitted
		const htaccess = await fs.readFile(
			path.join(outDir, ".htaccess"),
			"utf8",
		);
		expect(htaccess).toContain("RewriteBase /mapsight-assets/");
		expect(htaccess).toContain('<FilesMatch "^(simpleMap|embed)\\.js$">');
	});

	it("does not crash when public/img and public/data directories are missing", async () => {
		const appRoot = await makeTempDir("mapsight-plugin-no-img-");
		await setupHostAppFixture(appRoot, {
			withImg: false,
			withData: false,
			embedEntries: ["embed"],
		});

		const plugin = mapsightHostEmbedPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {},
			snippetSources: [{name: "simple", file: "index.html"}],
		});

		await expect(runWriteBundle(plugin)).resolves.toBeUndefined();

		const outDir = path.join(appRoot, "dist/mapsight-assets");
		await expect(fs.access(path.join(outDir, "img"))).rejects.toThrow();
		await expect(fs.access(path.join(outDir, "data"))).rejects.toThrow();

		const htaccess = await fs.readFile(
			path.join(outDir, ".htaccess"),
			"utf8",
		);
		expect(htaccess).toContain('<FilesMatch "^embed\\.js$">');
		expect(htaccess).not.toContain("(|");
	});

	it("skips writing .htaccess when writeHtaccess is false and honors custom dirs", async () => {
		const appRoot = await makeTempDir("mapsight-plugin-custom-");
		await setupHostAppFixture(appRoot, {
			outDir: "build/embed-out",
			embedEntries: ["embed"],
		});

		const plugin = mapsightHostEmbedPlugin(appRoot, {
			assetsBase: "/custom-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {},
			outDir: "build/embed-out",
			snippetsDir: "build/cms-snippets",
			writeHtaccess: false,
			snippetSources: [{name: "simple", file: "index.html"}],
		});

		await runWriteBundle(plugin);

		await expect(
			fs.access(path.join(appRoot, "build/embed-out/.htaccess")),
		).rejects.toThrow();
		await expect(
			fs.readFile(
				path.join(appRoot, "build/cms-snippets/simple.html"),
				"utf8",
			),
		).resolves.toContain("Deploy prefix example: /custom-assets/");
	});
});

describe("mapsightHostEmbedDevPlugin", () => {
	const appRoot = "/workspace/demo-app";

	it("defaults runtime entry alias to entries/embed.ts for backwards compatibility", async () => {
		const plugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {
				simpleMap: "entries/simpleMap.ts",
			},
		});

		const config = await runConfig(plugin);
		const aliases = config.resolve?.alias as Alias[];

		expect(aliases).toEqual([
			{
				find: "/mapsight-assets/assets/mapsight.css",
				replacement: path.resolve(
					appRoot,
					"entries/mapsight.entry.css",
				),
			},
			{
				find: "/mapsight-assets/assets/embed.js",
				replacement: path.resolve(appRoot, "entries/embed.ts"),
			},
			{
				find: "/mapsight-assets/assets/simpleMap.js",
				replacement: path.resolve(appRoot, "entries/simpleMap.ts"),
			},
		]);
	});

	it("derives runtime entry file from runtimeEntry and respects explicit runtimeEntryFile", async () => {
		const derivedPlugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets/",
			runtimeEntry: "customRuntime",
			appStylesheet: "mapsight.css",
			appStylesheetEntry: "styles/host.css",
			embedTypeEntries: {},
		});

		const derivedConfig = await runConfig(derivedPlugin);
		expect(derivedConfig.resolve?.alias).toEqual([
			{
				find: "/mapsight-assets/assets/mapsight.css",
				replacement: path.resolve(appRoot, "styles/host.css"),
			},
			{
				find: "/mapsight-assets/assets/customRuntime.js",
				replacement: path.resolve(appRoot, "entries/customRuntime.ts"),
			},
		]);

		const explicitPlugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			runtimeEntryFile: "src/custom-embed-entry.ts",
			appStylesheet: "mapsight.css",
			appStylesheetEntry: false,
			embedTypeEntries: {
				simpleMap: "src/simpleMap.ts",
			},
		});

		const explicitConfig = await runConfig(explicitPlugin);
		expect(explicitConfig.resolve?.alias).toEqual([
			{
				find: "/mapsight-assets/assets/embed.js",
				replacement: path.resolve(appRoot, "src/custom-embed-entry.ts"),
			},
			{
				find: "/mapsight-assets/assets/simpleMap.js",
				replacement: path.resolve(appRoot, "src/simpleMap.ts"),
			},
		]);
	});

	it("uses embedTypeEntries[runtimeEntry] when present without duplicating aliases", async () => {
		const plugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			appStylesheetEntry: false,
			embedTypeEntries: {
				embed: "src/runtime-embed.ts",
				simpleMap: "src/simple.ts",
			},
		});

		const config = await runConfig(plugin);
		expect(config.resolve?.alias).toEqual([
			{
				find: "/mapsight-assets/assets/embed.js",
				replacement: path.resolve(appRoot, "src/runtime-embed.ts"),
			},
			{
				find: "/mapsight-assets/assets/simpleMap.js",
				replacement: path.resolve(appRoot, "src/simple.ts"),
			},
		]);
	});

	it("trims entry names consistently and ignores Object.prototype keys like toString and constructor", async () => {
		const trimmedPlugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: " embed ",
			appStylesheet: " mapsight.css ",
			embedTypeEntries: {
				" simpleMap ": "entries/simpleMap.ts",
				"   ": "entries/ignored.ts",
			},
		});

		const trimmedConfig = await runConfig(trimmedPlugin);
		expect(trimmedConfig.resolve?.alias).toEqual([
			{
				find: "/mapsight-assets/assets/mapsight.css",
				replacement: path.resolve(
					appRoot,
					"entries/mapsight.entry.css",
				),
			},
			{
				find: "/mapsight-assets/assets/embed.js",
				replacement: path.resolve(appRoot, "entries/embed.ts"),
			},
			{
				find: "/mapsight-assets/assets/simpleMap.js",
				replacement: path.resolve(appRoot, "entries/simpleMap.ts"),
			},
		]);

		for (const protoName of ["toString", "constructor"] as const) {
			const protoPlugin = mapsightHostEmbedDevPlugin(appRoot, {
				assetsBase: "/mapsight-assets",
				runtimeEntry: protoName,
				appStylesheet: "mapsight.css",
				appStylesheetEntry: false,
				embedTypeEntries: {},
			});

			const protoConfig = await runConfig(protoPlugin);
			expect(protoConfig.resolve?.alias).toEqual([
				{
					find: `/mapsight-assets/assets/${protoName}.js`,
					replacement: path.resolve(
						appRoot,
						`entries/${protoName}.ts`,
					),
				},
			]);
		}
	});

	it("strips CMS hints in transformIndexHtml and dep-scan placeholders in rolldown plugin", async () => {
		const plugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {},
		});

		const transformed = await runTransformIndexHtml(
			plugin,
			"<script>const x = 1; <!-- mapsight:cms:replace x --></script>",
		);
		expect(transformed).toBe("<script>const x = 1;</script>");

		const config = await runConfig(plugin);
		const rolldownPlugins = config.optimizeDeps?.rolldownOptions?.plugins;
		expect(Array.isArray(rolldownPlugins)).toBe(true);
		const depScanPlugin = (
			rolldownPlugins as Array<{
				name: string;
				transform: {
					filter: {id: RegExp};
					handler: (code: string) => string;
				};
			}>
		)[0]!;

		expect(depScanPlugin.name).toBe("mapsight-host-embed-dep-scan");
		expect(depScanPlugin.transform.filter.id.test("index.html?id=0")).toBe(
			true,
		);
		expect(depScanPlugin.transform.handler("const x = 1; <!---->")).toBe(
			"const x = 1;",
		);
	});

	it("rewrites /img and /data paths (preserving queries) and serves virtual CSS stub in dev & preview", () => {
		const plugin = mapsightHostEmbedDevPlugin(appRoot, {
			assetsBase: "/mapsight-assets",
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			appStylesheetEntry: false,
			embedTypeEntries: {},
			dataDir: "geojson",
		});

		for (const target of ["dev", "preview"] as const) {
			const [middleware] = captureMiddlewares(plugin, target);
			expect(middleware).toBeDefined();

			// Virtual stylesheet response when appStylesheetEntry === false
			const cssRes = createMockResponse();
			const cssNext = vi.fn();
			middleware!(
				{
					url: "/mapsight-assets/assets/mapsight.css",
				} as IncomingMessage,
				cssRes.res,
				cssNext,
			);
			expect(cssRes.getStatusCode()).toBe(200);
			expect(cssRes.getHeader("content-type")).toBe(
				"text/css; charset=utf-8",
			);
			expect(cssRes.getBody()).toContain("Vite module graph");
			expect(cssNext).not.toHaveBeenCalled();

			// Rewrite /img/ preserving query string
			const imgReq = {
				url: "/mapsight-assets/img/icons/pin.svg?v=3",
			} as IncomingMessage;
			const imgNext = vi.fn();
			middleware!(imgReq, createMockResponse().res, imgNext);
			expect(imgReq.url).toBe("/img/icons/pin.svg?v=3");
			expect(imgNext).toHaveBeenCalledOnce();

			// Rewrite custom dataDir preserving query string
			const dataReq = {
				url: "/mapsight-assets/geojson/demo.json?t=1",
			} as IncomingMessage;
			const dataNext = vi.fn();
			middleware!(dataReq, createMockResponse().res, dataNext);
			expect(dataReq.url).toBe("/geojson/demo.json?t=1");
			expect(dataNext).toHaveBeenCalledOnce();

			// Unrelated path passes through
			const otherReq = {url: "/other/file.js"} as IncomingMessage;
			const otherNext = vi.fn();
			middleware!(otherReq, createMockResponse().res, otherNext);
			expect(otherReq.url).toBe("/other/file.js");
			expect(otherNext).toHaveBeenCalledOnce();
		}
	});
});

describe("mapsightSnippetHtmlEntryPlugin", () => {
	it("extracts snippet region only for the configured HTML entry file", async () => {
		const appRoot = await makeTempDir("mapsight-snippet-entry-");
		await fs.mkdir(path.join(appRoot, "app-shell"), {recursive: true});
		await fs.writeFile(
			path.join(appRoot, "app-shell/index.html"),
			`<!doctype html>
<html><body>
<!-- mapsight:snippet:start -->
<div id="app-root"></div>
<!-- mapsight:snippet:end -->
</body></html>`,
			"utf8",
		);

		const plugin = mapsightSnippetHtmlEntryPlugin(appRoot, {
			entryFile: "app-shell/index.html",
		});
		expect(plugin.apply).toBe("build");

		const matched = await runTransformIndexHtml(plugin, "<raw/>", {
			filename: path.join(appRoot, "app-shell/index.html"),
		});
		expect(matched).toBe('<div id="app-root"></div>');

		const unmatched = await runTransformIndexHtml(plugin, "<keep/>", {
			filename: path.join(appRoot, "other.html"),
		});
		expect(unmatched).toBe("<keep/>");

		// Windows-style backslash paths match cleanly on every OS
		const windowsMatched = await runTransformIndexHtml(plugin, "<raw/>", {
			filename: "C:\\repo\\app-shell\\index.html",
		});
		expect(windowsMatched).toBe('<div id="app-root"></div>');

		// Partial directory segment suffix does not falsely match
		const partialUnmatched = await runTransformIndexHtml(
			plugin,
			"<keep/>",
			{
				filename: "C:\\repo\\other-app-shell\\index.html",
			},
		);
		expect(partialUnmatched).toBe("<keep/>");

		// Root-level index.html with Windows path
		await fs.writeFile(
			path.join(appRoot, "index.html"),
			"<!-- mapsight:snippet:start --><main>ok</main><!-- mapsight:snippet:end -->",
			"utf8",
		);
		const rootPlugin = mapsightSnippetHtmlEntryPlugin(appRoot, {
			entryFile: "index.html",
		});
		const windowsRootMatched = await runTransformIndexHtml(
			rootPlugin,
			"<raw/>",
			{
				filename: "C:\\repo\\index.html",
			},
		);
		expect(windowsRootMatched).toBe("<main>ok</main>");
	});
});

describe("mapsightSnippetPreviewPlugin", () => {
	it("serves HTML and Markdown snippets and blocks path traversal", async () => {
		const appRoot = await makeTempDir("mapsight-snippet-preview-");
		const snippetsDir = path.join(appRoot, "dist/snippets");
		await fs.mkdir(snippetsDir, {recursive: true});
		await fs.writeFile(
			path.join(snippetsDir, "simple.html"),
			"<div>snippet</div>",
			"utf8",
		);
		await fs.writeFile(
			path.join(snippetsDir, "README.md"),
			"# Snippets",
			"utf8",
		);
		await fs.writeFile(path.join(appRoot, "secret.txt"), "secret", "utf8");

		const plugin = mapsightSnippetPreviewPlugin(appRoot);
		const [middleware] = captureMiddlewares(plugin, "preview");
		expect(middleware).toBeDefined();

		// Serves HTML snippet
		const htmlRes = createMockResponse();
		const htmlNext = vi.fn();
		middleware!(
			{url: "/cms-snippets/simple.html?foo=1"} as IncomingMessage,
			htmlRes.res,
			htmlNext,
		);
		await htmlRes.done;
		expect(htmlRes.getStatusCode()).toBe(200);
		expect(htmlRes.getHeader("content-type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(htmlRes.getBody()).toBe("<div>snippet</div>");
		expect(htmlNext).not.toHaveBeenCalled();

		// Serves Markdown README
		const mdRes = createMockResponse();
		const mdNext = vi.fn();
		middleware!(
			{url: "/cms-snippets/README.md"} as IncomingMessage,
			mdRes.res,
			mdNext,
		);
		await mdRes.done;
		expect(mdRes.getStatusCode()).toBe(200);
		expect(mdRes.getHeader("content-type")).toBe(
			"text/markdown; charset=utf-8",
		);
		expect(mdRes.getBody()).toBe("# Snippets");

		// Blocks path traversal
		const traversalRes = createMockResponse();
		const traversalNext = vi.fn();
		middleware!(
			{url: "/cms-snippets/../../secret.txt"} as IncomingMessage,
			traversalRes.res,
			traversalNext,
		);
		expect(traversalNext).toHaveBeenCalledOnce();
		expect(traversalRes.isEnded()).toBe(false);

		// Missing file falls through to next()
		const missingRes = createMockResponse();
		const missingNext = vi.fn();
		await new Promise<void>((resolve) => {
			middleware!(
				{url: "/cms-snippets/missing.html"} as IncomingMessage,
				missingRes.res,
				() => {
					missingNext();
					resolve();
				},
			);
		});
		expect(missingNext).toHaveBeenCalledOnce();
		expect(missingRes.isEnded()).toBe(false);

		// Non-matching prefix falls through
		const otherNext = vi.fn();
		middleware!(
			{url: "/other/simple.html"} as IncomingMessage,
			createMockResponse().res,
			otherNext,
		);
		expect(otherNext).toHaveBeenCalledOnce();
	});
});
