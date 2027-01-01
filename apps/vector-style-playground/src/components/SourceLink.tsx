import type {SourceRange} from "@mapsight/vector-style-compiler";

import {formatRange} from "../lib/sourceText.ts";

/**
 * Returns what moves the cursor to a source range. Undefined if the range is in
 * another file or the text has changed since it was compiled.
 */
export type GetJump = (
	range: SourceRange | null | undefined,
) => (() => void) | undefined;

type SourceLinkProps = {
	range: SourceRange | null | undefined;
	getJump: GetJump;
};

export default function SourceLink({range, getJump}: SourceLinkProps) {
	if (!range) {
		return <span className="source-link is-missing">no source</span>;
	}
	const jump = getJump(range);
	if (!jump) {
		return (
			<span className="source-link is-static">{formatRange(range)}</span>
		);
	}
	return (
		<button
			type="button"
			className="source-link"
			data-testid="source-link"
			data-line={range.start.line}
			title={`Jump to ${formatRange(range)}`}
			onClick={jump}
		>
			{formatRange(range)}
		</button>
	);
}
