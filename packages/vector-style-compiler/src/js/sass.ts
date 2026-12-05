import {existsSync, readFileSync, realpathSync, statSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

import * as sass from "sass";

import type {RawSourceMap} from "./diagnostics/types.ts";

export type CompileScssOptions = {
	/** Additional Sass load paths (default: `["node_modules"]`). */
	loadPaths?: string[];
	/**
	 * Emit a source map with embedded sources for diagnostics. Source file
	 * names are made relative to `sourceRoot`.
	 */
	sourceMap?: boolean;
	/** Directory that source map paths are relative to (default: `process.cwd()`). */
	sourceRoot?: string;
};

export type CompileScssResult = {
	css: string;
	sourceMap?: RawSourceMap;
};

function baseOptions({
	loadPaths = ["node_modules"],
	sourceMap = false,
}: CompileScssOptions) {
	return {
		loadPaths,
		style: "expanded",
		quietDeps: true,
		silenceDeprecations: ["legacy-js-api"],
		sourceMap,
		sourceMapIncludeSources: sourceMap,
	} satisfies sass.Options<"sync">;
}

function relativeSourceMap(
	map: unknown,
	sourceRoot = process.cwd(),
): RawSourceMap {
	const raw = map as RawSourceMap;
	return {
		...raw,
		sourceRoot: "",
		sources: raw.sources.map((source) =>
			source.startsWith("file:")
				? path
						.relative(sourceRoot, fileURLToPath(source))
						.split(path.sep)
						.join("/")
				: source,
		),
	};
}

/** Compiles an SCSS/Sass file with the options the CLI uses. */
export function compileScssFile(
	file: string,
	options: CompileScssOptions = {},
): CompileScssResult {
	const result = sass.compile(file, baseOptions(options));
	return {
		css: result.css,
		...(options.sourceMap &&
			result.sourceMap && {
				sourceMap: relativeSourceMap(
					result.sourceMap,
					options.sourceRoot,
				),
			}),
	};
}

export type CompileScssStringOptions = CompileScssOptions & {
	/**
	 * Only load files inside this directory, e.g. when compiling untrusted
	 * editor input in a development server. `file` must be inside it, and
	 * load paths are ignored.
	 */
	importRoot?: string;
};

const ROOTED_SCHEME = "vector-style-root:";

/** Importer that serves files below `root` under a URL scheme that cannot escape it. */
function createRootedImporter(root: string): sass.Importer<"sync"> {
	const realRoot = realpathSync(root);
	const isInside = (file: string, directory: string) =>
		file.startsWith(directory + path.sep);
	const toFile = (url: URL) =>
		path.join(root, ...decodeURIComponent(url.pathname).split("/"));
	const toUrl = (file: string) =>
		new URL(
			`${ROOTED_SCHEME}///${path
				.relative(root, file)
				.split(path.sep)
				.map(encodeURIComponent)
				.join("/")}`,
		);

	return {
		canonicalize(url) {
			const parsed = new URL(url);
			if (parsed.protocol !== ROOTED_SCHEME) {
				return null;
			}
			const file = toFile(parsed);
			const directory = path.dirname(file);
			const name = path.basename(file);
			const candidates = /\.(s[ac]ss|css)$/.test(name)
				? [name, `_${name}`]
				: [".scss", ".sass", ".css"].flatMap((ext) => [
						`${name}${ext}`,
						`_${name}${ext}`,
						`${name}/_index${ext}`,
						`${name}/index${ext}`,
					]);
			for (const candidate of candidates) {
				const resolved = path.join(directory, candidate);
				if (
					isInside(resolved, root) &&
					existsSync(resolved) &&
					statSync(resolved).isFile() &&
					// Symbolic links must not lead out of the root either.
					isInside(realpathSync(resolved), realRoot)
				) {
					return toUrl(resolved);
				}
			}
			return null;
		},
		load(canonicalUrl) {
			const file = toFile(canonicalUrl);
			return {
				contents: readFileSync(file, "utf8"),
				sourceMapUrl: pathToFileURL(file),
				syntax: file.endsWith(".sass")
					? "indented"
					: file.endsWith(".css")
						? "css"
						: "scss",
			};
		},
	};
}

/**
 * Compiles SCSS source text as if it was the file `file` (used for its
 * name in source maps and to resolve relative `@use`/`@import`).
 */
export function compileScssString(
	source: string,
	file: string,
	options: CompileScssStringOptions = {},
): CompileScssResult {
	let result: sass.CompileResult;
	if (options.importRoot === undefined) {
		result = sass.compileString(source, {
			...baseOptions(options),
			url: pathToFileURL(path.resolve(file)),
		});
	} else {
		const root = path.resolve(options.importRoot);
		const importer = createRootedImporter(root);
		const relativeFile = path.relative(root, path.resolve(file));
		if (relativeFile.startsWith("..") || path.isAbsolute(relativeFile)) {
			throw new Error(`${file} is not inside importRoot ${root}`);
		}
		result = sass.compileString(source, {
			...baseOptions({...options, loadPaths: []}),
			url: new URL(
				`${ROOTED_SCHEME}///${relativeFile.split(path.sep).map(encodeURIComponent).join("/")}`,
			),
			importer,
		});
		if (options.sourceMap && result.sourceMap) {
			const sourceRoot = options.sourceRoot ?? process.cwd();
			result.sourceMap.sources = result.sourceMap.sources.map((url) =>
				url.startsWith(ROOTED_SCHEME)
					? pathToFileURL(
							path.join(
								root,
								...decodeURIComponent(
									new URL(url).pathname,
								).split("/"),
							),
						).href
					: url,
			);
			return {
				css: result.css,
				sourceMap: relativeSourceMap(result.sourceMap, sourceRoot),
			};
		}
	}
	return {
		css: result.css,
		...(options.sourceMap &&
			result.sourceMap && {
				sourceMap: relativeSourceMap(
					result.sourceMap,
					options.sourceRoot,
				),
			}),
	};
}
