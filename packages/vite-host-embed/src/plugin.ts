import fs from "node:fs/promises";
import path from "node:path";

import type {Plugin} from "vite";

import {rewriteAbsoluteAssetPaths} from "./css.ts";
import {buildSnippetsFromHtml} from "./extract-snippets.ts";
import {finalizeAppStylesheet, finalizeEntryModules} from "./finalize.ts";
import {buildHtaccess} from "./htaccess.ts";
import {renderSnippetsReadme} from "./snippets.ts";
import type {HostEmbedConfig} from "./types.ts";

function isMissingPathError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === "ENOENT"
	);
}

async function copyDirectoryIfExists(
	source: string,
	destination: string,
): Promise<void> {
	try {
		await fs.access(source);
	} catch (error) {
		if (isMissingPathError(error)) {
			return;
		}
		throw error;
	}

	await fs.cp(source, destination, {recursive: true});
}

export function mapsightHostEmbedPlugin(
	appRoot: string,
	config: HostEmbedConfig,
): Plugin {
	const outDir = path.join(appRoot, config.outDir ?? "dist/mapsight-assets");
	const assetsDir = path.join(outDir, "assets");
	const imgSource = path.join(appRoot, config.imgDir ?? "public/img");
	const dataSource = path.join(appRoot, config.dataDir ?? "public/data");
	const snippetsDir = path.join(
		appRoot,
		config.snippetsDir ?? "dist/snippets",
	);
	const writeHtaccess = config.writeHtaccess ?? true;

	return {
		name: "mapsight-host-embed",
		apply: "build",
		async writeBundle() {
			await copyDirectoryIfExists(imgSource, path.join(outDir, "img"));
			await copyDirectoryIfExists(dataSource, path.join(outDir, "data"));
			await finalizeAppStylesheet(assetsDir, config);
			await finalizeEntryModules(assetsDir, config);
			await rewriteAbsoluteAssetPaths(assetsDir, config.assetsBase);
			await fs.mkdir(snippetsDir, {recursive: true});

			const snippetEntries = buildSnippetsFromHtml(appRoot, config);

			for (const [name, snippet] of Object.entries(snippetEntries)) {
				await fs.writeFile(
					path.join(snippetsDir, `${name}.html`),
					snippet.contents,
					"utf8",
				);
			}

			await fs.writeFile(
				path.join(snippetsDir, "README.md"),
				renderSnippetsReadme(config),
				"utf8",
			);

			if (writeHtaccess) {
				await fs.writeFile(
					path.join(outDir, ".htaccess"),
					buildHtaccess(config),
					"utf8",
				);
			}
		},
	};
}
