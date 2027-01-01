import type {
	SourceRange,
	StyleDiagnostic,
} from "@mapsight/vector-style-compiler";

/** Endpoint of the playground's Vite plugin that compiles the edited SCSS. */
export const COMPILE_ENDPOINT = "/__vector-style-playground/compile";

/** Virtual module id prefix of generated style modules. */
export const MODULE_ID_PREFIX = "\0vector-style-playground:";

export type ModuleKind = "production" | "diagnostics";

/** Browser URL of a generated module (Vite's encoding of virtual ids). */
export const moduleUrl = (revision: number, kind: ModuleKind) =>
	`/@id/__x00__vector-style-playground:${revision}/${kind}.js`;

export type CompiledStyle = {
	ok: true;
	css: string;
	/** Output of `compile(css)`. */
	production: string;
	/** Output of `compile(css, {diagnostics: true, sourceMap})`. */
	diagnostics: string;
	timings: {sassMs: number; compileMs: number};
};

export type CompileSuccess = CompiledStyle & {
	revision: number;
	sourceName: string;
	productionUrl: string;
	diagnosticsUrl: string;
};

export type CompileFailure = {
	ok: false;
	/** `limit`: the style needs too much time or memory, or its code is too large. */
	stage: "sass" | "compile" | "limit";
	error: StyleDiagnostic;
};

export type CompileResponse = CompileSuccess | CompileFailure;

export function compileFailure(
	stage: CompileFailure["stage"],
	message: string,
	source: SourceRange | null = null,
): CompileFailure {
	return {
		ok: false,
		stage,
		error: {
			code: "compile-error",
			severity: "error",
			message,
			group: "default",
			style: null,
			properties: [],
			source,
			related: [],
			ruleIds: [],
		},
	};
}
