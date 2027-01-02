import path from "node:path";
import {fileURLToPath} from "node:url";

import {defineConfig} from "vite";

import {
	createWorkspaceDevAliases,
	repoRoot,
	workspacePackages,
} from "../../configs/vite-workspace-dev.mts";
import {stylePlaygroundPlugin} from "./server/stylePlaygroundPlugin.ts";

const appDir = path.dirname(fileURLToPath(import.meta.url));

const PLAYGROUND_PORT = 5179;

/** Modules a generated style module can import (pre-bundled to avoid reloads). */
const STYLE_RUNTIME_DEPS = [
	"ol/style/Style",
	"ol/style/Image",
	"ol/style/Icon",
	"ol/style/Circle",
	"ol/style/Stroke",
	"ol/style/Text",
	"ol/style/Fill",
	"ol/style/RegularShape",
];

export default defineConfig({
	clearScreen: false,
	server: {
		host: "127.0.0.1",
		port: PLAYGROUND_PORT,
		strictPort: true,
	},
	resolve: {
		alias: [
			{
				// Browser-safe entry, resolved from source like other workspace packages.
				find: "@mapsight/vector-style-compiler/explainFeatureStyle",
				replacement: path.join(
					repoRoot,
					"packages/vector-style-compiler/src/js/explainFeatureStyle.ts",
				),
			},
			...createWorkspaceDevAliases(),
		],
	},
	optimizeDeps: {
		entries: ["index.html"],
		include: STYLE_RUNTIME_DEPS,
		exclude: [...workspacePackages],
	},
	plugins: [
		stylePlaygroundPlugin({
			fixturesDir: path.join(appDir, "src/fixtures"),
		}),
	],
});
