import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

import type {SourceRange} from "../../src/js/diagnostics/types.ts";
import {compileScssFile} from "../../src/js/sass.ts";

export const scssFixtureDir = fileURLToPath(
	new URL("../fixtures/scss/", import.meta.url),
);

export function readScssFixture(name: string) {
	return readFileSync(path.join(scssFixtureDir, name), "utf8");
}

/** Compiles a fixture like the CLI in diagnostics mode. */
export function compileScssFixture(name = "debugger.scss") {
	const {css, sourceMap} = compileScssFile(path.join(scssFixtureDir, name), {
		loadPaths: [scssFixtureDir],
		sourceMap: true,
		sourceRoot: scssFixtureDir,
	});
	if (!sourceMap) {
		throw new Error("Sass did not return a source map");
	}
	return {css, sourceMap};
}

/** Range of the `occurrence`-th `snippet` in `text`, with an exclusive end. */
export function rangeOf(
	text: string,
	snippet: string,
	source: string,
	occurrence = 0,
): SourceRange {
	let offset = -1;
	for (let i = 0; i <= occurrence; i++) {
		offset = text.indexOf(snippet, offset + 1);
		if (offset === -1) {
			throw new Error(`"${snippet}" #${occurrence} not found`);
		}
	}
	const before = text.slice(0, offset).split("\n");
	const line = before.length;
	const column = before.at(-1)!.length + 1;
	const lines = snippet.split("\n");
	return {
		source,
		start: {line, column},
		end:
			lines.length === 1
				? {line, column: column + snippet.length}
				: {
						line: line + lines.length - 1,
						column: lines.at(-1)!.length + 1,
					},
	};
}
