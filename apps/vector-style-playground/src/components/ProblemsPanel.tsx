import type {StyleDiagnostic} from "@mapsight/vector-style-compiler";

import {formatRange} from "../lib/sourceText.ts";
import type {GetJump} from "./SourceLink.tsx";

type ProblemsPanelProps = {
	diagnostics: StyleDiagnostic[];
	/** False before the first result and after a failed request. */
	compiled: boolean;
	getJump: GetJump;
};

function Problem({
	diagnostic,
	jump,
}: {
	diagnostic: StyleDiagnostic;
	jump: (() => void) | undefined;
}) {
	const Element = jump ? "button" : "div";
	return (
		<Element
			{...(jump && {type: "button", onClick: jump})}
			className={`problem problem-${diagnostic.severity}`}
			data-testid="diagnostic-item"
			data-code={diagnostic.code}
		>
			<span className="problem-code">{diagnostic.code}</span>
			<span className="problem-location">
				{formatRange(diagnostic.source)}
			</span>
			<span className="problem-message">{diagnostic.message}</span>
		</Element>
	);
}

export default function ProblemsPanel({
	diagnostics,
	compiled,
	getJump,
}: ProblemsPanelProps) {
	return (
		<section
			className="problems"
			aria-label="Problems"
			data-testid="problems"
		>
			<header className="panel-header">
				<h2>Problems</h2>
				<span
					className={`count-pill${diagnostics.length ? " has-items" : ""}`}
				>
					{diagnostics.length}
				</span>
			</header>
			{diagnostics.length === 0 && compiled && (
				<p className="problems-empty" data-testid="problems-empty">
					No warnings. Every declaration can take effect.
				</p>
			)}
			{diagnostics.length > 0 && (
				<ul className="problems-list">
					{diagnostics.map((diagnostic, index) => (
						<li key={index}>
							<Problem
								diagnostic={diagnostic}
								jump={getJump(diagnostic.source)}
							/>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
