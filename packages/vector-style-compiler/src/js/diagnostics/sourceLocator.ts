import type {AtRule, Declaration, Rule} from "postcss";

import {type SourceMapLookup, createSourceMapLookup} from "./sourceMap.ts";
import type {RawSourceMap, SourcePosition, SourceRange} from "./types.ts";

export type LocatedNode = {
	/** Original range (SCSS via the source map, else the CSS range). */
	source: SourceRange | null;
	/** Range in the compiled CSS. */
	css: SourceRange | null;
};

type LocatableNode = AtRule | Rule | Declaration;

export type SourceLocatorOptions = {
	/** Source map from the CSS back to its sources, e.g. Sass `result.sourceMap`. */
	sourceMap?: RawSourceMap | string;
	/** Name reported for the CSS itself (default `"<css>"`). */
	sourceFile?: string;
};

export type SourceLocator = {
	locate(node: LocatableNode): LocatedNode;
	/** Source files that were referenced by located ranges, in first-use order. */
	usedSources(): string[];
};

type TextIndex = {
	text: string;
	lineStarts: number[];
};

function indexText(text: string): TextIndex {
	const lineStarts = [0];
	for (let i = 0; i < text.length; i++) {
		if (text.charCodeAt(i) === 10) {
			lineStarts.push(i + 1);
		}
	}
	return {text, lineStarts};
}

function toOffset(index: TextIndex, {line, column}: SourcePosition) {
	const lineStart = index.lineStarts[line - 1];
	if (lineStart === undefined) {
		return null;
	}
	return lineStart + column - 1;
}

function toPosition(index: TextIndex, offset: number): SourcePosition {
	let low = 0;
	let high = index.lineStarts.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if (index.lineStarts[middle]! <= offset) {
			low = middle;
		} else {
			high = middle - 1;
		}
	}
	return {line: low + 1, column: offset - index.lineStarts[low]! + 1};
}

function trimmedEnd(text: string, start: number, end: number) {
	let result = end;
	while (result > start && /\s/.test(text[result - 1]!)) {
		result--;
	}
	return result;
}

type Syntax = "css" | "scss" | "indented";

const syntaxOf = (source: string): Syntax =>
	source.endsWith(".sass")
		? "indented"
		: source.endsWith(".css")
			? "css"
			: "scss";

/**
 * Finds the exclusive end offset of a selector (up to `{`) or a declaration
 * (up to and including `;`, or up to `}`) starting at `start`. In the indented
 * syntax, a declaration also ends with its line.
 * Comments, strings, brackets, parentheses and Sass interpolation are skipped.
 */
export function scanNodeEnd(
	text: string,
	start: number,
	kind: "rule" | "decl",
	syntax: Syntax = "css",
): number {
	let depth = 0;
	let quote = "";

	for (let i = start; i < text.length; i++) {
		const char = text[i]!;
		if (quote) {
			if (char === "\\") {
				i++;
			} else if (char === quote) {
				quote = "";
			}
			continue;
		}
		if (char === '"' || char === "'") {
			quote = char;
			continue;
		}
		if (char === "\\") {
			i++;
			continue;
		}
		const comment = char === "/" ? text[i + 1] : undefined;
		// In parentheses, two slashes are most likely part of a URL.
		if (
			comment === "*" ||
			(comment === "/" && syntax !== "css" && depth === 0)
		) {
			const end = text.indexOf(comment === "*" ? "*/" : "\n", i + 2);
			if (end === -1) {
				break;
			}
			i = comment === "*" ? end + 1 : end - 1;
			continue;
		}
		if (char === "#" && text[i + 1] === "{") {
			depth++;
			i++;
			continue;
		}
		if (char === "(" || char === "[") {
			depth++;
			continue;
		}
		if (char === ")" || char === "]" || (char === "}" && depth > 0)) {
			depth = Math.max(0, depth - 1);
			continue;
		}
		if (depth > 0) {
			continue;
		}
		if (kind === "rule") {
			if (char === "{") {
				return trimmedEnd(text, start, i);
			}
			continue;
		}
		if (char === ";") {
			return i + 1;
		}
		if (
			char === "}" ||
			char === "{" ||
			(syntax === "indented" && char === "\n")
		) {
			return trimmedEnd(text, start, i);
		}
	}

	return trimmedEnd(text, start, text.length);
}

function nodeKind(node: LocatableNode) {
	return node.type === "rule" ? "rule" : "decl";
}

/**
 * Locates PostCSS nodes in the compiled CSS and, if a source map is given,
 * in the original sources. Only used in diagnostics mode.
 */
export function createSourceLocator(
	css: string,
	{sourceMap, sourceFile = "<css>"}: SourceLocatorOptions = {},
): SourceLocator {
	const cssIndex = indexText(css);
	const lookup: SourceMapLookup | null = sourceMap
		? createSourceMapLookup(
				typeof sourceMap === "string"
					? (JSON.parse(sourceMap) as RawSourceMap)
					: sourceMap,
			)
		: null;
	const sourceIndexes = new Map<number, TextIndex | null>();
	const used = new Set<string>();

	function sourceIndex(index: number) {
		if (!sourceIndexes.has(index)) {
			const content = lookup?.sourcesContent[index];
			sourceIndexes.set(index, content ? indexText(content) : null);
		}
		return sourceIndexes.get(index)!;
	}

	function cssRange(node: LocatableNode): SourceRange | null {
		const start = node.source?.start;
		if (!start) {
			return null;
		}
		const startOffset =
			start.offset ?? toOffset(cssIndex, start) ?? undefined;
		if (startOffset === undefined) {
			return null;
		}
		const parsedEnd =
			node.type === "decl" ? node.source?.end?.offset : undefined;
		const endOffset =
			parsedEnd ?? scanNodeEnd(css, startOffset, nodeKind(node));
		return {
			source: sourceFile,
			start: {line: start.line, column: start.column},
			end: toPosition(cssIndex, endOffset),
		};
	}

	return {
		locate(node) {
			const css = cssRange(node);
			if (!css) {
				return {source: null, css: null};
			}
			if (!lookup) {
				used.add(css.source);
				return {source: css, css};
			}

			const original = lookup.originalPositionFor(css.start);
			if (!original) {
				return {source: null, css};
			}
			const start = {line: original.line, column: original.column};
			const content = sourceIndex(original.sourceIndex);
			let end: SourcePosition;
			const startOffset = content ? toOffset(content, start) : null;
			if (content && startOffset !== null) {
				end = toPosition(
					content,
					scanNodeEnd(
						content.text,
						startOffset,
						nodeKind(node),
						syntaxOf(original.source),
					),
				);
			} else {
				// Without sources content, assume the CSS text length on one line.
				end = {
					line: start.line,
					column:
						start.column +
						(css.end.line === css.start.line
							? css.end.column - css.start.column
							: 1),
				};
			}
			used.add(original.source);
			return {source: {source: original.source, start, end}, css};
		},
		usedSources() {
			return [...used];
		},
	};
}
