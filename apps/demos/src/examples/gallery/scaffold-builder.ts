import paint from "../../../../../packages/traffic-style/src/scss/mixins/_simplestyle.scss?raw";
import theme from "../../../../../packages/ui/src/scss/themes/_day-night.scss?raw";
import {EXAMPLE_RAW_SOURCES} from "../manifests/index.ts";
import type {ExampleMeta, ScaffoldFile} from "../shared/types.ts";
import {createZipBlob, triggerDownload} from "../shared/zip.ts";

// Load the numbered entry files on demand. Code and downloads both use the
// same project, including only the helpers and styles that example needs.
const sources = import.meta.glob<string>(
	[
		"/examples/demos/**/*",
		"!/examples/demos/**/[0-9]*.tsx",
		"/examples/shared/{geo,styles,smart-city-mock}.ts",
		"/osm-tile-url.ts",
		"/msui.scss",
		"/vector-styles/examples/_*.scss",
		"/count-aggregator/register-static-mock.ts",
		"/mock-service-worker.ts",
	],
	{query: "?raw", import: "default", eager: true},
);

// Include the exact library sources until the minimum package versions in the
// downloadable project contain these modules. Resolve only imports we use.
const uiModules = import.meta.glob<string>(
	[
		"../../../../../packages/ui/src/js/hooks/{useMapActions,useMapSelector,useFeatureSelection,useFeatureSourceActions,useMapInteraction,useMapController}.ts",
		"../../../../../packages/ui/src/js/plugins/map-defaults.ts",
		"../../../../../packages/ui/src/js/components/map-frame.tsx",
	],
	{query: "?raw", import: "default", eager: true},
);

function includeUiModules(files: Map<string, string>) {
	const paths: Record<string, string[]> = {};
	const project = [...files.values()].join("\n");
	for (const [file, content] of Object.entries(uiModules)) {
		const path = file.split("/src/js/")[1]!;
		const name = "@mapsight/ui/" + path.replace(/\.tsx?$/, "");
		if (!project.includes('"' + name + '"')) continue;
		const local = "src/ui/" + path;
		paths[name] = ["./" + local];
		files.set(
			local,
			content
				.replaceAll('from "../', 'from "@mapsight/ui/')
				.replaceAll(
					'from "./',
					'from "@mapsight/ui/' + path.split("/")[0] + "/",
				),
		);
	}
	return paths;
}

const mockFiles = import.meta.glob<string>(
	[
		"../../../vite.count-aggregator-mock.ts",
		"../../../count-aggregator-mock/mock-api.ts",
	],
	{query: "?raw", import: "default", eager: true},
);

export async function loadExampleRawSource(meta: ExampleMeta): Promise<string> {
	const load = EXAMPLE_RAW_SOURCES[meta.sourcePath];
	if (!load) throw new Error(`Missing source for ${meta.slug}`);
	return load();
}

function packageJson(meta: ExampleMeta, sensors: boolean) {
	return {
		name: `mapsight-${meta.slug}`,
		private: true,
		type: "module",
		scripts: {
			styles: "vector-style-compiler src/vector-styles/examples.scss --output src/generated/mapsight-vector-styles --name examples",
			assets: "traffic-copy-assets --dest public/img && pnpm styles",
			dev: "pnpm assets && vite",
			build: "pnpm assets && vite build",
			preview: "vite preview",
			typecheck: "pnpm styles && tsc --noEmit",
		},
		dependencies: {
			"@mapsight/core": "^14.8.0",
			"@mapsight/lib-ol": "^4.4.0",
			"@mapsight/traffic-style": "^5.8.0",
			"@mapsight/ui": "^7.15.0",
			...(sensors && {
				"@mapsight/count-aggregator-api": "^1.5.2",
				"@mapsight/count-aggregator-ui": "^3.3.0",
				"react-select": "^5.10.2",
			}),
			"@tanstack/react-query": "^5.108.4",
			"breakpoint-sass": "^3.0.0",
			"hint.css": "^3.0.0",
			ol: "^10.11.0",
			"ol-mapbox-style": "^13.8.0",
			proj4: "^2.23.0",
			react: "^19.3.1",
			"react-dom": "^19.3.1",
			"react-redux": "^9.3.1",
			reselect: "^5.3.0",
		},
		devDependencies: {
			"@mapsight/vector-style-compiler": "^13.3.2",
			"@tailwindcss/vite": "^4.3.5",
			"@types/geojson": "^7946.0.16",
			"@types/node": "^24.19.4",
			"@types/react": "^19.3.3",
			"@types/react-dom": "^19.3.0",
			sass: "1.108.2",
			tailwindcss: "^4.3.5",
			typescript: "^7.0.2",
			vite: "^8.3.8",
		},
	};
}

const tsconfig = {
	compilerOptions: {
		target: "ES2024",
		module: "ESNext",
		moduleResolution: "bundler",
		jsx: "react-jsx",
		types: ["vite/client", "node"],
		noEmit: true,
		allowJs: true,
		resolveJsonModule: true,
		allowImportingTsExtensions: true,
		skipLibCheck: true,
		strict: true,
	},
	include: ["src"],
};

function viteConfig(sensors: boolean) {
	return `import {resolve} from "node:path";
import tailwindcss from "@tailwindcss/vite";
import {defineConfig} from "vite";
${sensors ? 'import {countAggregatorMockPlugin} from "./vite.count-aggregator-mock.ts";\n' : ""}
export default defineConfig({
	plugins: [tailwindcss()${sensors ? ", countAggregatorMockPlugin()" : ""}],
	resolve: {
		tsconfigPaths: true,
		alias: [{find: /^~(.+)/, replacement: resolve("node_modules/$1")}],
	},
	css: {preprocessorOptions: {scss: {quietDeps: true, loadPaths: ["node_modules"]}}},${sensors ? '\n\tworker: {rolldownOptions: {output: {entryFileNames: "mock-service-worker.js"}}},' : ""}
});
`;
}

function entryPoint(sensors: boolean) {
	return `import "@mapsight/traffic-style/pictograms-fontawesome";
import {configureReactModalAppElement} from "@mapsight/ui/react-modal-app-element";
import {createRoot} from "react-dom/client";
import Example from "./Example.tsx";
import "./global.css";
import "./msui.scss";
${sensors ? 'import {registerStaticMock} from "./count-aggregator/register-static-mock.ts";\n\nawait registerStaticMock();\n' : ""}
configureReactModalAppElement("#root");
createRoot(document.getElementById("root")!).render(<Example />);
`;
}

export function buildScaffoldFiles(
	meta: ExampleMeta,
	rawSource: string,
): ScaffoldFile[] {
	if (!meta.sourcePath.startsWith("../")) {
		throw new Error(`Unexpected example path: ${meta.sourcePath}`);
	}
	const demoPath = "/examples/" + meta.sourcePath.slice(3);
	const sensors = meta.track === "t06";
	const files = new Map<string, string>();

	// Leave gallery categories and numbering out of the reader's project.
	function projectPath(path: string) {
		if (path === demoPath) return "src/Example.tsx";
		return (
			"src" +
			path
				.replace(/^\/examples\/demos\/t\d+\//, "/")
				.replace(/^\/examples\/shared\//, "/shared/")
		);
	}

	function include(path: string, content = sources[path]) {
		const output = projectPath(path);
		if (files.has(output) || path.startsWith("/generated/")) return;
		if (content === undefined)
			throw new Error(`Missing project file: ${path}`);
		files.set(output, content);
		if (!/\.tsx?$/.test(path)) return;
		// Follow local imports before shortening their paths in the export.
		const imports = /((?:from\s+|import\s*(?:\(\s*)?)["'])(\.[^"']+)/g;
		const rewritten = content.replace(
			imports,
			(_, prefix: string, name: string) => {
				const {
					pathname: imported,
					search,
					hash,
				} = new URL(name, "https://example.org" + path);
				include(imported);
				const from = output.split("/").slice(0, -1);
				const to = projectPath(imported).split("/");
				while (from.length && from[0] === to[0]) {
					from.shift();
					to.shift();
				}
				return (
					prefix +
					(from.length ? "../".repeat(from.length) : "./") +
					to.join("/") +
					search +
					hash
				);
			},
		);
		files.set(output, rewritten);
	}

	files.set(
		"package.json",
		JSON.stringify(packageJson(meta, sensors), null, "\t") + "\n",
	);
	files.set(
		"pnpm-workspace.yaml",
		'allowBuilds:\n  "@parcel/watcher": true\n',
	);
	files.set("src/main.tsx", entryPoint(sensors));
	include(demoPath, rawSource);
	files.set(
		"index.html",
		`<!doctype html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>${meta.title.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</title>
	</head>
	<body>
		<div id="root" data-ms-theme="light"></div>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
`,
	);
	files.set("vite.config.ts", viteConfig(sensors));
	const paths = includeUiModules(files);
	files.set(
		"tsconfig.json",
		JSON.stringify(
			{
				...tsconfig,
				compilerOptions: {...tsconfig.compilerOptions, paths},
			},
			null,
			"\t",
		) + "\n",
	);
	files.set(
		"src/global.css",
		'@import "tailwindcss";\nhtml, body, #root { height: 100%; margin: 0; }\n',
	);
	include(
		"/msui.scss",
		sources["/msui.scss"]!.replace(
			"~@mapsight/ui/src/scss/themes/day-night",
			"./themes/day-night",
		),
	);
	include("/themes/_day-night.scss", theme);
	const styles = meta.vectorStyles ?? ["common"];
	for (const name of styles) {
		const path = `/vector-styles/examples/_${name}.scss`;
		if (name === "simplestyle") {
			include("/vector-styles/mixins/_simplestyle.scss", paint);
			include(
				path,
				sources[path]!.replace(
					"@mapsight/traffic-style/src/scss/mixins/simplestyle",
					"../mixins/simplestyle",
				),
			);
		} else include(path);
	}
	files.set(
		"src/vector-styles/examples.scss",
		styles.map((name) => `@use "examples/${name}";\n`).join(""),
	);

	if (sensors) {
		for (const [key, content] of Object.entries(mockFiles)) {
			if (!key.startsWith("../../../")) {
				throw new Error(`Unexpected mock file path: ${key}`);
			}
			files.set(key.slice(9), content);
		}

		// Share the sensor data between Vite and the static service worker
		// without bringing in the demos app's unrelated station fixtures.
		include(
			"/count-aggregator/mock-api.ts",
			`import {resolveSmartCityMock} from "../examples/shared/smart-city-mock.ts";

export type MockHttpResponse = NonNullable<ReturnType<typeof resolveSmartCityMock>>;

export function resolveCountAggregatorMockRequest(url: string) {
	return resolveSmartCityMock(new URL(url, "http://demos.local"));
}
`,
		);
		include("/mock-service-worker.ts");
		include("/count-aggregator/register-static-mock.ts");
	}

	files.set(
		"README.md",
		`# ${meta.title}

${meta.summary}

Use Node.js 24 and pnpm. Run \`pnpm install\` followed by \`pnpm dev\`.
Open \`src/Example.tsx\` to edit the example. Run \`pnpm build\` to build the static site.
The data is illustrative. Replace it with your own before publishing.

${meta.scaffoldNotes.map((note) => "- " + note).join("\n")}
`,
	);
	return Array.from(files, ([path, content]) => ({path, content}));
}

export function downloadDemoScaffoldZip(meta: ExampleMeta, rawSource: string) {
	const folder = "mapsight-" + meta.slug;
	const zip = createZipBlob(
		buildScaffoldFiles(meta, rawSource).map(({path, content}) => ({
			path: folder + "/" + path,
			content,
		})),
	);
	triggerDownload(zip, folder + ".zip");
}
