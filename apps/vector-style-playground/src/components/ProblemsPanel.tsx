import type {
	SourceRange,
	StyleDiagnostic,
} from "@mapsight/vector-style-compiler";

import {formatRange} from "../lib/sourceText.ts";

type ProblemsPanelProps = {
	diagnostics: StyleDiagnostic[];
	onJump: (range: SourceRange) => void;
};

export default function ProblemsPanel({
	diagnostics,
	onJump,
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
			{diagnostics.length === 0 ? (
				<p className="problems-empty" data-testid="problems-empty">
					No warnings. Every declaration can take effect.
				</p>
			) : (
				<ul className="problems-list">
					{diagnostics.map((diagnostic, index) => (
						<li key={index}>
							<button
								type="button"
								className={`problem problem-${diagnostic.severity}`}
								data-testid="diagnostic-item"
								data-code={diagnostic.code}
								disabled={!diagnostic.source}
								onClick={() =>
									diagnostic.source &&
									onJump(diagnostic.source)
								}
							>
								<span className="problem-code">
									{diagnostic.code}
								</span>
								<span className="problem-location">
									{formatRange(diagnostic.source)}
								</span>
								<span className="problem-message">
									{diagnostic.message}
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
