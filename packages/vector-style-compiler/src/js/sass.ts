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

const withPartial = (file: string) => [
	path.join(path.dirname(file), `_${path.basename(file)}`),
	file,
];

/**
 * The files that Sass tries for a path, in its order. Only one file of a group
 * may exist. `@import` prefers import-only files such as `_colors.import.scss`.
 */
function candidateGroups(file: string, fromImport: boolean): string[][] {
	const extension = /\.(s[ac]ss|css)$/.exec(file)?.[0];
	if (extension) {
		const importOnly = `${file.slice(0, -extension.length)}.import${extension}`;
		return [...(fromImport ? [importOnly] : []), file].map(withPartial);
	}
	return [file, path.join(file, "index")]
		.flatMap((base) => (fromImport ? [`${base}.import`, base] : [base]))
		.flatMap((base) => [
			[`${base}.sass`, `${base}.scss`].flatMap(withPartial),
			withPartial(`${base}.css`),
		]);
}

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
		canonicalize(url, {fromImport}) {
			const parsed = new URL(url);
			if (parsed.protocol !== ROOTED_SCHEME) {
				return null;
			}
			const isAllowed = (file: string) =>
				isInside(file, root) &&
				existsSync(file) &&
				statSync(file).isFile() &&
				// Symbolic links must not lead out of the root either.
				isInside(realpathSync(file), realRoot);
			for (const group of candidateGroups(toFile(parsed), fromImport)) {
				const [found, ...others] = group.filter(isAllowed);
				if (found === undefined) {
					continue;
				}
				if (others.length) {
					throw new Error(
						`It's not clear which file to import. Found:\n${[
							found,
							...others,
						]
							.map((file) => `  ${path.relative(root, file)}`)
							.join("\n")}`,
					);
				}
				return toUrl(found);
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
