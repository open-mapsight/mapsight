import path from "node:path";

import compile from "@mapsight/vector-style-compiler";
import type {SourceRange} from "@mapsight/vector-style-compiler";
import {compileScssString} from "@mapsight/vector-style-compiler/sass";

import {
	type CompileFailure,
	type CompiledStyle,
	compileFailure,
} from "../src/lib/protocol.ts";

/** The largest style in this repository compiles to 2 million characters. */
const MAX_OUTPUT_LENGTH = 8_000_000;

export type CompileStyleOptions = {
	/** Directory of the edited stylesheet; Sass may only load files inside it. */
	fixturesDir: string;
	/** File name of the edited stylesheet inside `fixturesDir`. */
	sourceName: string;
	maxOutputLength?: number;
};

type SassError = {
	sassMessage?: string;
	span?: {
		url?: URL;
		start: {line: number; column: number};
		end: {line: number; column: number};
	};
};

function sassFailure(error: unknown, sourceName: string) {
	const {sassMessage, span} = error as SassError;
	return compileFailure(
		"sass",
		`Sass: ${sassMessage ?? String(error)}`,
		span && {
			// Relative to `fixturesDir`, like the names in the source map.
			source: span.url
				? decodeURIComponent(span.url.pathname).slice(1)
				: sourceName,
			start: {line: span.start.line + 1, column: span.start.column + 1},
			end: {line: span.end.line + 1, column: span.end.column + 1},
		},
	);
}

/** Compiles the SCSS text to the production and the diagnostics module. */
export default function compileStyle(
	source: string,
	{
		fixturesDir,
		sourceName,
		maxOutputLength = MAX_OUTPUT_LENGTH,
	}: CompileStyleOptions,
): CompiledStyle | CompileFailure {
	const tooLarge = () =>
		compileFailure(
			"limit",
			`The generated code has more than ${maxOutputLength} characters. Does a loop or a mixin repeat too much?`,
		);

	const started = performance.now();
	let css: string;
	let sourceMap;
	try {
		({css, sourceMap} = compileScssString(
			source,
			path.join(fixturesDir, sourceName),
			{
				sourceMap: true,
				sourceRoot: fixturesDir,
				importRoot: fixturesDir,
			},
		));
	} catch (error) {
		return sassFailure(error, sourceName);
	}
	if (css.length > maxOutputLength) {
		return tooLarge();
	}

	const compileStarted = performance.now();
	let production: string;
	let diagnostics: string;
	try {
		// First with diagnostics, because only its errors have a source range.
		diagnostics = compile(css, {diagnostics: true, sourceMap});
		production = compile(css);
	} catch (error) {
		const {message, source: range} = error as {
			message?: string;
			source?: SourceRange | null;
		};
		return compileFailure(
			"compile",
			`Compiler: ${message ?? String(error)}`,
			range,
		);
	}
	if (production.length + diagnostics.length > maxOutputLength) {
		return tooLarge();
	}

	return {
		ok: true,
		css,
		production,
		diagnostics,
		timings: {
			sassMs: compileStarted - started,
			compileMs: performance.now() - compileStarted,
		},
	};
}
