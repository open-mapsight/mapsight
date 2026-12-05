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

/**
 * Compiles SCSS source text as if it was the file `file` (used for its
 * name in source maps and to resolve relative `@use`/`@import`).
 */
export function compileScssString(
	source: string,
	file: string,
	options: CompileScssOptions = {},
): CompileScssResult {
	const result = sass.compileString(source, {
		...baseOptions(options),
		url: pathToFileURL(path.resolve(file)),
		importer: {
			findFileUrl: (url) =>
				new URL(url, pathToFileURL(path.resolve(file))),
		},
	});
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
