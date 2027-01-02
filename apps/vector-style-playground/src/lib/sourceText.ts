import type {SourceRange} from "@mapsight/vector-style-compiler";

/** Offset of a 1-based line/column in `text`, clamped to the text. */
export function offsetOf(text: string, line: number, column: number) {
	let offset = 0;
	for (let current = 1; current < line; current++) {
		const next = text.indexOf("\n", offset);
		if (next === -1) {
			return text.length;
		}
		offset = next + 1;
	}
	const lineEnd = text.indexOf("\n", offset);
	const maxColumnOffset = (lineEnd === -1 ? text.length : lineEnd) - offset;
	return offset + Math.min(Math.max(column - 1, 0), maxColumnOffset);
}

/** 1-based line and column of an offset in `text`. */
export function positionOf(text: string, offset: number) {
	const before = text.slice(0, offset);
	const line = before.split("\n").length;
	return {line, column: offset - (before.lastIndexOf("\n") + 1) + 1};
}

export function rangeOffsets(text: string, range: SourceRange) {
	const start = offsetOf(text, range.start.line, range.start.column);
	const end = offsetOf(text, range.end.line, range.end.column);
	return {start, end: Math.max(start, end)};
}

export function formatRange(range: SourceRange | null | undefined) {
	return range
		? `${range.source}:${range.start.line}:${range.start.column}`
		: "unknown source";
}
