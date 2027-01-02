import {useMemo, useState} from "react";

import {diffLines, toHunks} from "../lib/diff.ts";
import type {CompileSuccess} from "../lib/protocol.ts";
import SegmentedControl from "./SegmentedControl.tsx";

type CodePanelProps = {
	result: CompileSuccess;
};

type Mode = "production" | "diagnostics" | "diff";

const MODES: Array<[Mode, string]> = [
	["production", "diagnostics: false"],
	["diagnostics", "diagnostics: true"],
	["diff", "Diff"],
];

const formatBytes = (text: string) => {
	const bytes = new TextEncoder().encode(text).length;
	return bytes > 4096 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`;
};

function CodeListing({code, testId}: {code: string; testId: string}) {
	const lines = code.split("\n");
	return (
		<pre
			className="code-listing"
			data-testid={testId}
			role="region"
			aria-label="Generated JavaScript"
			// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Let keyboard users scroll.
			tabIndex={0}
		>
			{lines.map((line, index) => (
				<div key={index} className="code-line">
					<span className="code-line-number">{index + 1}</span>
					<span className="code-line-text">{line || " "}</span>
				</div>
			))}
		</pre>
	);
}

export default function CodePanel({result}: CodePanelProps) {
	const [mode, setMode] = useState<Mode>("diff");

	const diff = useMemo(() => {
		const lines = diffLines(
			result.production.split("\n"),
			result.diagnostics.split("\n"),
		);
		return {
			hunks: toHunks(lines, 2),
			added: lines.filter((l) => l.type === "add").length,
			removed: lines.filter((l) => l.type === "remove").length,
		};
	}, [result]);

	return (
		<div className="code-panel" data-testid="code-panel">
			<div className="code-toolbar">
				<SegmentedControl
					label="Generated JavaScript"
					options={MODES}
					value={mode}
					onChange={setMode}
					testIdPrefix="code-mode"
				/>
				<div className="code-stats" data-testid="code-stats">
					<span>
						production {formatBytes(result.production)} ·{" "}
						{result.production.split("\n").length} lines
					</span>
					<span>
						diagnostics {formatBytes(result.diagnostics)} ·{" "}
						{result.diagnostics.split("\n").length} lines
					</span>
					<span
						className={
							diff.removed === 0 ? "diff-pill ok" : "diff-pill"
						}
						data-testid="diff-summary"
						data-added={diff.added}
						data-removed={diff.removed}
					>
						+{diff.added} −{diff.removed}
						{diff.removed === 0 && " · additions only"}
					</span>
				</div>
			</div>
			{mode === "production" && (
				<CodeListing
					code={result.production}
					testId="code-production"
				/>
			)}
			{mode === "diagnostics" && (
				<CodeListing
					code={result.diagnostics}
					testId="code-diagnostics"
				/>
			)}
			{mode === "diff" && (
				<pre
					className="code-listing diff-listing"
					data-testid="code-diff"
					role="region"
					aria-label="Difference between both outputs"
					// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Let keyboard users scroll.
					tabIndex={0}
				>
					{diff.hunks.map((hunk, index) => (
						<div key={index} className="diff-hunk">
							<div className="diff-hunk-header">
								@@ −{hunk.oldStart},{hunk.oldLength} +
								{hunk.newStart},{hunk.newLength} @@
							</div>
							{hunk.lines.map((line, lineIndex) => (
								<div
									key={lineIndex}
									className={`code-line diff-${line.type}`}
									data-diff={line.type}
								>
									<span className="code-line-number">
										{line.type === "add"
											? ""
											: line.oldLine}
									</span>
									<span className="code-line-number">
										{line.type === "remove"
											? ""
											: line.newLine}
									</span>
									<span className="diff-marker">
										{line.type === "add"
											? "+"
											: line.type === "remove"
												? "−"
												: " "}
									</span>
									<span className="code-line-text">
										{line.text || " "}
									</span>
								</div>
							))}
						</div>
					))}
				</pre>
			)}
		</div>
	);
}
