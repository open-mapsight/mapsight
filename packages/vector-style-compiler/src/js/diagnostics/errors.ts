import type {LocatedNode} from "./sourceLocator.ts";
import type {SourceRange} from "./types.ts";

export function formatSourceRange(range: SourceRange | null | undefined) {
	return range
		? `${range.source}:${range.start.line}:${range.start.column}`
		: "<unknown>";
}

/**
 * Compile error with the source range of the rule that failed. Only thrown
 * in diagnostics mode; the default compile path keeps throwing plain errors.
 */
export class VectorStyleCompileError extends Error {
	readonly source: SourceRange | null;
	readonly css: SourceRange | null;

	constructor(message: string, {source, css}: LocatedNode, cause?: unknown) {
		super(message, cause === undefined ? undefined : {cause});
		this.name = "VectorStyleCompileError";
		this.source = source;
		this.css = css;
	}

	static fromNode(error: unknown, located: LocatedNode) {
		if (error instanceof VectorStyleCompileError) {
			return error;
		}
		const message = error instanceof Error ? error.message : String(error);
		return new VectorStyleCompileError(
			`${formatSourceRange(located.source ?? located.css)}: ${message}`,
			located,
			error,
		);
	}
}
