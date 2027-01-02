import cssToRules from "./cssToRules.ts";
import {
	type AnalyzeOptions,
	analyzeStyle,
	formatDiagnostic,
} from "./diagnostics/analyze.ts";
import {
	createProgramAnnotations,
	serializeProvenance,
} from "./diagnostics/annotations.ts";
import type {
	RawSourceMap,
	StyleDiagnostic,
	StyleProvenance,
} from "./diagnostics/types.ts";
import findSourceWarnings from "./findSourceWarnings.ts";
import findStyleWarnings from "./findStyleWarnings.ts";
import rulesToTree from "./rulesToTree.ts";
import defaultTemplate, {
	type Template,
	declarationTemplate,
} from "./template.ts";
import treeToProgram from "./treeToProgram.ts";

export type * from "./diagnostics/types.ts";
export {VectorStyleCompileError} from "./diagnostics/errors.ts";
export {formatDiagnostic};
export {default as explainFeatureStyle} from "./explainFeatureStyle.ts";
export type * from "./explainFeatureStyle.ts";

export type Options = {
	template?: Template;
	additionalData?: Record<string, string | number>;
	baseIndent?: number;
	/**
	 * Called once per warning about the style source, for example a selector
	 * that never matches, an unknown property, or a style that sets `circle-*`
	 * properties without `image-type`. Warnings never change the generated
	 * output. Without a callback they are dropped.
	 * In diagnostics mode messages are prefixed with their source location.
	 */
	onWarning?: (message: string) => void;
	/**
	 * Opt-in diagnostics mode for development and tooling. The generated
	 * declaration program gets comments naming the rule and source line of
	 * every branch and assignment, and the module additionally exports
	 * `mapsightStyleDiagnostics` ({@link StyleProvenance}) for
	 * `explainFeatureStyle`. The style function itself behaves the same.
	 *
	 * Off by default: without it the output is unchanged and no provenance
	 * is collected.
	 */
	diagnostics?: boolean;
	/**
	 * Source map from `content` back to its sources, e.g. the
	 * `sourceMap` of `sass.compile(file, {sourceMap: true})`. Diagnostics
	 * mode only; ranges then point at the SCSS instead of the CSS.
	 */
	sourceMap?: RawSourceMap | string;
	/** Name of `content` in source ranges when no source map is given. */
	sourceFile?: string;
	/** Receives structured diagnostics with source ranges (diagnostics mode only). */
	onDiagnostic?: (diagnostic: StyleDiagnostic) => void;
};

function compileWithDiagnostics(
	content: string,
	{
		template = defaultTemplate,
		additionalData = {},
		baseIndent = 2,
		onWarning,
		onDiagnostic,
		sourceMap,
		sourceFile,
	}: Options,
) {
	const {rules, tree, provenance} = analyzeStyle(content, {
		sourceMap,
		sourceFile,
	});
	for (const diagnostic of provenance.diagnostics) {
		onDiagnostic?.(diagnostic);
		onWarning?.(formatDiagnostic(diagnostic));
	}

	return template({
		__meta: {
			...rules.__meta,
			diagnostics: serializeProvenance(provenance),
			uncommentedProgram2: treeToProgram(tree, "declaration", baseIndent),
		},
		program0:
			rules.__meta.volatileCalcExpressions.length > 0
				? treeToProgram(tree, "volatileHash", baseIndent)
				: "",
		program1: treeToProgram(tree, "hash", baseIndent),
		program2: treeToProgram(
			tree,
			"declaration",
			baseIndent,
			createProgramAnnotations(provenance),
		),
		...additionalData,
	});
}

export default function compileMapsightVectorStyle(
	content: string,
	options: Options = {},
) {
	if (options.diagnostics) {
		return compileWithDiagnostics(content, options);
	}

	const {
		template = defaultTemplate,
		additionalData = {},
		baseIndent = 2,
		onWarning,
	} = options;
	const rules = cssToRules(content);
	if (onWarning) {
		[
			...findStyleWarnings(rules.rules),
			...findSourceWarnings(content),
		].forEach((message) => onWarning(message));
	}
	const tree = rulesToTree(rules.rules);
	return template({
		__meta: rules.__meta,
		program0:
			rules.__meta.volatileCalcExpressions.length > 0
				? treeToProgram(tree, "volatileHash", baseIndent)
				: "",
		program1: treeToProgram(tree, "hash", baseIndent),
		program2: treeToProgram(tree, "declaration", baseIndent),
		...additionalData,
	});
}

/** Compile trusted Mapsight CSS at build time, without a renderer dependency in the output. */
export function compileStyleDeclarations(
	content: string,
	options: Pick<Options, "onWarning"> = {},
) {
	return compileMapsightVectorStyle(content, {
		...options,
		template: declarationTemplate,
		baseIndent: 1,
	});
}

/**
 * Analyzes a stylesheet without generating code: compiled rules with source
 * ranges, the evaluation plan of the generated style function and
 * structured diagnostics. The result is JSON-serializable and can be passed
 * to `explainFeatureStyle`.
 */
export function analyzeMapsightVectorStyle(
	content: string,
	options: AnalyzeOptions = {},
): StyleProvenance {
	return analyzeStyle(content, options).provenance;
}
