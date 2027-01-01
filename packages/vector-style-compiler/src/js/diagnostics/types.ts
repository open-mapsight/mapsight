import type {Check} from "../cssToRules/mapSelectorPart.ts";

/** 1-based line and column, as used by PostCSS, Sass spans and editors. */
export type SourcePosition = {
	line: number;
	column: number;
};

/**
 * A range in a source file. `end` is exclusive, so a declaration
 * `a: b;` at line 3, column 2 ends at column 8.
 */
export type SourceRange = {
	/** File name or URL of the source (from the Sass source map or `sourceFile`). */
	source: string;
	start: SourcePosition;
	end: SourcePosition;
};

/** Source Map revision 3, as returned by `sass.compile*({sourceMap: true})`. */
export type RawSourceMap = {
	version: number;
	sources: string[];
	names?: string[];
	mappings: string;
	file?: string;
	sourceRoot?: string;
	sourcesContent?: Array<string | null>;
};

export type DeclarationProvenance = {
	/** Hyphenated declaration path including nested property blocks, e.g. `circle-fill-color`. */
	property: string;
	/** `property` split into the declaration object path. */
	path: string[];
	/** Compiled JavaScript value expression, as assigned in the generated program. */
	value: string | number | null;
	/** Value text as written in the compiled CSS. */
	cssValue: string;
	/** Original (SCSS) range, or the CSS range when no source map was given. */
	source: SourceRange | null;
	/** Range in the CSS that was handed to the compiler. */
	css: SourceRange | null;
};

export type ConditionProvenance = {
	/** The selector of the selector list that produced this condition. */
	selector: string;
	group: string;
	style?: string;
	/** Pseudo-class state (`:hover`). */
	state?: string;
	checks?: Check[];
	/** JavaScript predicate equivalent to the generated `if` (null = unconditional). */
	expression: string | null;
};

export type RuleProvenance = {
	/** Index in the compiled rule list; stable for one compilation. */
	id: number;
	/** Selector list as written in the compiled CSS. */
	selector: string;
	group: string;
	source: SourceRange | null;
	css: SourceRange | null;
	conditions: ConditionProvenance[];
	/** Declarations in the order the compiler merges them (last one wins). */
	declarations: DeclarationProvenance[];
};

/**
 * One step of the generated `declarationFunction`, in execution order.
 * `style`/`state` are `"default"` for the unconditioned branches.
 */
export type EvaluationStep = {
	style: string;
	state: string;
	ruleId: number;
	/** JavaScript predicate of the generated `if`, null when the rule always applies in its branch. */
	condition: string | null;
	/**
	 * The single checks of `condition`. On entering a branch, the generated
	 * function evaluates those of all its steps, before any rule applies.
	 */
	checks?: string[];
};

export type StyleDiagnosticCode =
	"missing-image-type" | "source-warning" | "compile-error";

export type StyleDiagnosticSeverity = "error" | "warning" | "info";

export type RelatedSource = {
	message: string;
	source: SourceRange | null;
	ruleId?: number;
	property?: string;
};

export type StyleDiagnostic = {
	code: StyleDiagnosticCode;
	severity: StyleDiagnosticSeverity;
	message: string;
	/** Style group (`default` unless a `.group` selector was used). */
	group: string;
	/** Named style (`#name`), or null for rules without a style selector. */
	style: string | null;
	/** Declarations the diagnostic is about. */
	properties: string[];
	/** Primary location, e.g. the first declaration that has no effect. */
	source: SourceRange | null;
	related: RelatedSource[];
	/** Rules the diagnostic is about; empty for a `source-warning`. */
	ruleIds: number[];
};

/** Everything a debugger needs to explain a compiled style. JSON-serializable. */
export type StyleProvenance = {
	version: 1;
	/** Source files referenced by the ranges. */
	sources: string[];
	/** `allowedStyles` of the generated style function. */
	styleNames: string[];
	/** `allowedProps` of the generated style function. */
	allowedProps: string[];
	rules: RuleProvenance[];
	plan: EvaluationStep[];
	diagnostics: StyleDiagnostic[];
};
