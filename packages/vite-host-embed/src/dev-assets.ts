import path from "node:path";

import type {Connect, Plugin, PreviewServer, ViteDevServer} from "vite";

import {
	stripCmsHintsForDevHtml,
	stripHtmlCommentPlaceholdersFromScript,
} from "./extract-snippets.ts";
import type {HostEmbedConfig} from "./types.ts";

const HTML_SCRIPT_VIRTUAL_MODULE_RE = /\?id=\d+$/;

function depScanStripCmsHintsPlugin() {
	return {
		name: "mapsight-host-embed-dep-scan",
		transform: {
			filter: {id: HTML_SCRIPT_VIRTUAL_MODULE_RE},
			handler(code: string) {
				return stripHtmlCommentPlaceholdersFromScript(code);
			},
		},
	};
}

export type HostEmbedDevAssetsOptions = Pick<
	HostEmbedConfig,
	| "assetsBase"
	| "runtimeEntry"
	| "runtimeEntryFile"
	| "appStylesheet"
	| "embedTypeEntries"
> & {
	/**
	 * Dev CSS entry resolved for `${assetsBase}/assets/${appStylesheet}`.
	 * Set to `false` when the runtime entry imports CSS through Vite's module graph.
	 */
	appStylesheetEntry?: string | false;
	/** Public data directory name for `${assetsBase}/data/` rewrites. Default: `data`. */
	dataDir?: string;
};

function stripTrailingSlashes(value: string): string {
	let end = value.length;
	while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
		end -= 1;
	}
	return value.slice(0, end);
}

/** Map deploy asset URLs to source modules during `vite` dev / preview. */
export function mapsightHostEmbedDevPlugin(
	appRoot: string,
	options: HostEmbedDevAssetsOptions,
): Plugin {
	const normalizedAssetsBase = stripTrailingSlashes(options.assetsBase);
	const assetsBase = `${normalizedAssetsBase}/assets`;
	const imgBase = `${normalizedAssetsBase}/img`;
	const dataDir = options.dataDir ?? "data";
	const dataBase = `${normalizedAssetsBase}/${dataDir}`;
	const appStylesheet = options.appStylesheet.trim();
	const stylesheetEntry =
		options.appStylesheetEntry === false
			? false
			: (options.appStylesheetEntry ?? "entries/mapsight.entry.css");
	const stylesheetUrl = `${assetsBase}/${appStylesheet}`;
	const runtimeEntry = options.runtimeEntry.trim();

	const normalizedEmbedTypeEntries = new Map<string, string>();
	for (const [rawName, modulePath] of Object.entries(
		options.embedTypeEntries,
	)) {
		const name = rawName.trim();
		if (name.length > 0) {
			normalizedEmbedTypeEntries.set(name, modulePath);
		}
	}

	const ownRuntimeTypeEntry = Object.prototype.hasOwnProperty.call(
		options.embedTypeEntries,
		runtimeEntry,
	)
		? options.embedTypeEntries[runtimeEntry]
		: normalizedEmbedTypeEntries.get(runtimeEntry);

	const runtimeEntryFile =
		options.runtimeEntryFile ??
		ownRuntimeTypeEntry ??
		`entries/${runtimeEntry || "embed"}.ts`;

	const aliases = [
		...(stylesheetEntry === false || appStylesheet.length === 0
			? []
			: [
					{
						find: stylesheetUrl,
						replacement: path.resolve(appRoot, stylesheetEntry),
					},
				]),
		...(runtimeEntry.length === 0
			? []
			: [
					{
						find: `${assetsBase}/${runtimeEntry}.js`,
						replacement: path.resolve(appRoot, runtimeEntryFile),
					},
				]),
		...[...normalizedEmbedTypeEntries.entries()]
			.filter(([name]) => name !== runtimeEntry)
			.map(([name, modulePath]) => ({
				find: `${assetsBase}/${name}.js`,
				replacement: path.resolve(appRoot, modulePath),
			})),
	];

	const rewriteDeployPaths: Connect.NextHandleFunction = (req, res, next) => {
		const rawUrl = req.url ?? "";
		const queryIndex = rawUrl.indexOf("?");
		const pathname =
			queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
		const query = queryIndex === -1 ? "" : rawUrl.slice(queryIndex);

		if (stylesheetEntry === false && pathname === stylesheetUrl) {
			res.statusCode = 200;
			res.setHeader("Content-Type", "text/css; charset=utf-8");
			res.end(
				"/* Styles are injected by the Vite module graph in dev. */\n",
			);
		} else if (pathname === imgBase || pathname.startsWith(`${imgBase}/`)) {
			req.url = `${pathname.replace(imgBase, "/img")}${query}`;
			next();
		} else if (
			pathname === dataBase ||
			pathname.startsWith(`${dataBase}/`)
		) {
			req.url = `${pathname.replace(dataBase, `/${dataDir}`)}${query}`;
			next();
		} else {
			next();
		}
	};

	const applyDeployPathRewrites = (server: ViteDevServer | PreviewServer) => {
		server.middlewares.use(rewriteDeployPaths);
	};

	return {
		name: "mapsight-host-embed-dev-assets",
		config: () => ({
			resolve: {
				alias: aliases,
			},
			optimizeDeps: {
				rolldownOptions: {
					plugins: [depScanStripCmsHintsPlugin()],
				},
			},
		}),
		transformIndexHtml: {
			order: "pre",
			handler(html) {
				return stripCmsHintsForDevHtml(html);
			},
		},
		configureServer: applyDeployPathRewrites,
		configurePreviewServer: applyDeployPathRewrites,
	};
}
