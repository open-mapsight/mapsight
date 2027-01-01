import type {StyleProvenance} from "@mapsight/vector-style-compiler";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {
	COMPILE_ENDPOINT,
	type CompileFailure,
	type CompileResponse,
	type CompileSuccess,
} from "./protocol.ts";

export type LoadedStyle = {
	/** The SCSS text that was compiled. Source ranges are positions in it. */
	sourceText: string;
	result: CompileSuccess;
	/** Default export of the production module; draws the map. */
	styleFunction: MapsightStyleFunction;
	/** `mapsightStyleDiagnostics` export of the diagnostics module. */
	provenance: StyleProvenance;
};

export type FailedStyle = {
	/** The SCSS text that was compiled. Source ranges are positions in it. */
	sourceText: string;
	error: CompileFailure["error"];
};

export type CompileOutcome =
	{ok: true; loaded: LoadedStyle} | {ok: false; failure: FailedStyle};

/** Compiles the SCSS on the dev server and imports both generated modules. */
export async function compileAndLoad(
	source: string,
	signal?: AbortSignal,
): Promise<CompileOutcome> {
	const response = await fetch(COMPILE_ENDPOINT, {
		method: "POST",
		headers: {"Content-Type": "application/json"},
		body: JSON.stringify({source}),
		signal,
	});
	const body = (await response.json()) as CompileResponse | {error: string};
	if (!("ok" in body)) {
		throw new Error(body.error);
	}
	if (!body.ok) {
		return {
			ok: false,
			failure: {sourceText: source, error: body.error},
		};
	}

	const [production, diagnostics] = await Promise.all([
		import(/* @vite-ignore */ body.productionUrl) as Promise<{
			default: MapsightStyleFunction;
		}>,
		import(/* @vite-ignore */ body.diagnosticsUrl) as Promise<{
			mapsightStyleDiagnostics: StyleProvenance;
		}>,
	]);

	return {
		ok: true,
		loaded: {
			sourceText: source,
			result: body,
			styleFunction: production.default,
			provenance: diagnostics.mapsightStyleDiagnostics,
		},
	};
}
