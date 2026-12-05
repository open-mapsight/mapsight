import type {SourceRange} from "@mapsight/vector-style-compiler";

import {formatRange} from "../lib/sourceText.ts";

type SourceLinkProps = {
	range: SourceRange | null | undefined;
	onJump: (range: SourceRange) => void;
	/** Only ranges in the edited file can be jumped to. */
	editableSource: string;
};

export default function SourceLink({
	range,
	onJump,
	editableSource,
}: SourceLinkProps) {
	if (!range) {
		return <span className="source-link is-missing">no source</span>;
	}
	if (range.source !== editableSource) {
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
			onClick={() => onJump(range)}
		>
			{formatRange(range)}
		</button>
	);
}
