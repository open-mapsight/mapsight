import type {StyleDiagnostic} from "@mapsight/vector-style-compiler";

/** Endpoint of the playground's Vite plugin that compiles the edited SCSS. */
export const COMPILE_ENDPOINT = "/__vector-style-playground/compile";

/** Virtual module id prefix of generated style modules. */
export const MODULE_ID_PREFIX = "\0vector-style-playground:";

export type ModuleKind = "production" | "diagnostics";

/** Browser URL of a generated module (Vite's encoding of virtual ids). */
export const moduleUrl = (revision: number, kind: ModuleKind) =>
	`/@id/__x00__vector-style-playground:${revision}/${kind}.js`;

export type CompileSuccess = {
	ok: true;
	revision: number;
	sourceName: string;
	css: string;
	/** Output of `compile(css)`. */
	production: string;
	/** Output of `compile(css, {diagnostics: true, sourceMap})`. */
	diagnostics: string;
	productionUrl: string;
	diagnosticsUrl: string;
	timings: {sassMs: number; compileMs: number};
};

export type CompileFailure = {
	ok: false;
	stage: "sass" | "compile";
	error: StyleDiagnostic;
};

export type CompileResponse = CompileSuccess | CompileFailure;
