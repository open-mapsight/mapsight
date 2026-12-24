import {execFileSync} from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

const root = resolve(import.meta.dirname, "..");
const native = join(root, "packages/react-native");
const readme = readFileSync(join(native, "README.md"), "utf8");
const example = readme
	.replaceAll("\r\n", "\n")
	.split("## Map and list\n")[1]
	?.match(/```tsx\n([\s\S]*?)\n```/u)?.[1];
if (!example)
	throw new Error("Missing map and list example in the React Native README");

function version(directory: string): string {
	const manifest = JSON.parse(
		readFileSync(join(directory, "package.json"), "utf8"),
	) as {version: string};
	return manifest.version;
}

execFileSync(
	"pnpm",
	["exec", "turbo", "build", "--filter=@mapsight/react-native"],
	{
		cwd: root,
		stdio: "inherit",
	},
);

const app = mkdtempSync(join(tmpdir(), "mapsight-metro-"));
try {
	const write = (file: string, text: string) =>
		writeFileSync(join(app, file), text);
	const dependencies: Record<string, string> = {};
	const overrides: Record<string, string> = {};
	// Keep transitive workspace imports on the same tarballs as the app.
	for (const name of [
		"core",
		"lib-ol",
		"lib-redux",
		"ui-headless",
		"maplibre",
		"react-native",
	]) {
		const cwd = join(root, "packages", name);
		execFileSync("pnpm", ["pack", "--pack-destination", app], {cwd});
		const id = "@mapsight/" + name;
		dependencies[id] = `file:./mapsight-${name}-${version(cwd)}.tgz`;
		overrides[id] = "$" + id;
	}
	for (const peer of [
		"react",
		"react-native",
		"react-redux",
		"@maplibre/maplibre-react-native",
	]) {
		dependencies[peer] = version(join(native, "node_modules", peer));
	}
	write(
		"package.json",
		JSON.stringify({
			name: "mapsight-metro-smoke",
			private: true,
			dependencies,
			overrides,
			devDependencies: {
				"@babel/core": "7",
				"@babel/plugin-transform-class-static-block": "7",
				"@babel/plugin-transform-export-namespace-from": "7",
				"@react-native/babel-preset": dependencies["react-native"],
				"@react-native/metro-config": dependencies["react-native"],
				metro: "^0.87.1",
			},
			scripts: {
				bundle: "metro build App.tsx --max-workers 2 --no-dev --no-minify",
			},
		}),
	);
	write("App.tsx", example);
	write(
		"metro.config.js",
		'module.exports = require("@react-native/metro-config").getDefaultConfig(__dirname);',
	);
	write(
		"babel.config.js",
		`module.exports = {
		presets: ["module:@react-native/babel-preset"],
		plugins: [
			"@babel/plugin-transform-class-static-block",
			"@babel/plugin-transform-export-namespace-from",
		],
	};`,
	);

	const options = {cwd: app, stdio: "inherit"} as const;
	execFileSync(
		"npm",
		["install", "--ignore-scripts", "--no-audit", "--no-fund"],
		options,
	);
	const hermes = join(
		app,
		"node_modules/hermes-compiler/hermesc",
		{darwin: "osx-bin", win32: "win64-bin"}[process.platform as string] ??
			"linux64-bin",
		process.platform === "win32" ? "hermesc.exe" : "hermesc",
	);
	for (const platform of ["android", "ios"]) {
		const output = platform + ".js";
		execFileSync(
			"npm",
			["run", "bundle", "--", "--platform", platform, "--out", output],
			options,
		);
		if (!statSync(join(app, output)).size)
			throw new Error("Empty " + platform + " bundle");
		// Metro accepts syntax that the engine of the app rejects.
		execFileSync(
			hermes,
			["-w", "-emit-binary", "-O", "-out", platform + ".hbc", output],
			options,
		);
	}
} finally {
	rmSync(app, {recursive: true, force: true});
}
