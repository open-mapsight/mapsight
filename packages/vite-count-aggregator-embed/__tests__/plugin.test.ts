import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type {Plugin} from "vite";
import {afterEach, describe, expect, it} from "vitest";

import {
	type CountAggregatorAppShellEmbedConfig,
	finalizeCountAggregatorAppShellPlugin,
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

async function runCloseBundle(plugin: Plugin): Promise<void> {
	const hook = plugin.closeBundle;
	const handler = typeof hook === "function" ? hook : hook?.handler;
	if (!handler) {
		throw new Error(`Plugin ${plugin.name} has no closeBundle hook`);
	}
	await handler.call({} as never);
}

describe("finalizeCountAggregatorAppShellPlugin", () => {
	it("rewrites CSS URLs, extracts stripped HTML snippet, removes deploy subtree, and writes valid .htaccess", async () => {
		const appRoot = await makeTempDir("mapsight-count-agg-full-");
		const outDir = path.join(appRoot, "dist/count-aggregator");
		const assetsDir = path.join(outDir, "assets");
		const builtHtmlDir = path.join(outDir, "count-aggregator");

		await fs.mkdir(assetsDir, {recursive: true});
		await fs.mkdir(builtHtmlDir, {recursive: true});

		await fs.writeFile(
			path.join(assetsDir, "app-abcd1234.css"),
			".a{background:url(\"/img/icon.svg\")}.b{background:url('/img/pin.svg')}.c{background:url(/img/marker.svg)}",
			"utf8",
		);
		await fs.writeFile(
			path.join(builtHtmlDir, "index.html"),
			`<!doctype html>
<meta charset="utf-8">
<link rel="stylesheet" href="/count-aggregator/assets/app-abcd1234.css">
<div id="count-aggregator-root"></div>
<script type="module" src="/count-aggregator/assets/index-abcd1234.js"></script>`,
			"utf8",
		);

		const config: CountAggregatorAppShellEmbedConfig = {
			outDir: "dist/count-aggregator",
			snippetsDir: "dist/snippets",
			snippetName: "count-aggregator",
			builtHtmlRelativePath: "count-aggregator/index.html",
			removeFromDeployRelativePath: "count-aggregator",
			assetsRewriteBase: "/mapsight-assets",
			htaccessBase: "/count-aggregator/",
			cacheConfig: {
				runtimeEntry: "embed",
				appStylesheet: "mapsight.css",
				embedTypeEntries: {},
			},
			snippetDescription: "Custom count-aggregator description",
		};

		const plugin = finalizeCountAggregatorAppShellPlugin(appRoot, config);
		expect(plugin.name).toBe(
			"mapsight-count-aggregator-app-shell-finalize",
		);
		expect(plugin.apply).toBe("build");

		await runCloseBundle(plugin);

		// CSS URLs rewritten (double-quoted, single-quoted, and unquoted)
		await expect(
			fs.readFile(path.join(assetsDir, "app-abcd1234.css"), "utf8"),
		).resolves.toBe(
			".a{background:url(\"/mapsight-assets/img/icon.svg\")}.b{background:url('/mapsight-assets/img/pin.svg')}.c{background:url(/mapsight-assets/img/marker.svg)}",
		);

		// Snippet extracted with doctype/charset stripped
		const snippet = await fs.readFile(
			path.join(appRoot, "dist/snippets/count-aggregator.html"),
			"utf8",
		);
		expect(snippet).toContain("Custom count-aggregator description");
		expect(snippet).toContain("under /count-aggregator/.");
		expect(snippet).not.toContain("<!doctype html>");
		expect(snippet).not.toContain("<meta charset");
		expect(snippet).toContain('<div id="count-aggregator-root"></div>');

		// Built HTML directory removed from deploy output
		await expect(fs.access(builtHtmlDir)).rejects.toThrow();

		// Valid .htaccess emitted without broken `(|embed)` regex
		const htaccess = await fs.readFile(
			path.join(outDir, ".htaccess"),
			"utf8",
		);
		expect(htaccess).toContain("RewriteBase /count-aggregator/");
		expect(htaccess).not.toContain("/count-aggregator//");
		expect(htaccess).toContain('<FilesMatch "^embed\\.js$">');
		expect(htaccess).not.toContain("(|");
		expect(htaccess).toContain('<FilesMatch "^mapsight\\.css$">');
	});

	it("does not crash when assets directory is missing and preserves deploy subtree when removeFromDeployRelativePath is omitted", async () => {
		const appRoot = await makeTempDir("mapsight-count-agg-no-assets-");
		const outDir = path.join(appRoot, "dist/count-aggregator");
		await fs.mkdir(outDir, {recursive: true});

		await fs.writeFile(
			path.join(outDir, "index.html"),
			`<!doctype html><div id="root"></div>`,
			"utf8",
		);

		const plugin = finalizeCountAggregatorAppShellPlugin(appRoot, {
			outDir: "dist/count-aggregator",
			snippetsDir: "dist/snippets",
			snippetName: "shell",
			builtHtmlRelativePath: "index.html",
			assetsRewriteBase: "/mapsight-assets",
			htaccessBase: "/count-aggregator",
			cacheConfig: {
				runtimeEntry: "embed.v1",
				appStylesheet: "app.min.css",
				embedTypeEntries: {
					"extra+entry": "entries/extra.ts",
				},
			},
		});

		await expect(runCloseBundle(plugin)).resolves.toBeUndefined();

		// Original HTML preserved since removeFromDeployRelativePath was omitted
		await expect(
			fs.access(path.join(outDir, "index.html")),
		).resolves.toBeUndefined();

		// Default description used
		const snippet = await fs.readFile(
			path.join(appRoot, "dist/snippets/shell.html"),
			"utf8",
		);
		expect(snippet).toContain("Mapsight count-aggregator CMS embed");
		expect(snippet).toContain('<div id="root"></div>');

		// Escaped regex characters in .htaccess
		const htaccess = await fs.readFile(
			path.join(outDir, ".htaccess"),
			"utf8",
		);
		expect(htaccess).toContain(
			'<FilesMatch "^(extra\\+entry|embed\\.v1)\\.js$">',
		);
		expect(htaccess).toContain('<FilesMatch "^app\\.min\\.css$">');
	});
});
