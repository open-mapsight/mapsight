import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import type {
	SourceRange,
	StyleDiagnostic,
} from "@mapsight/vector-style-compiler";

import {rangeOffsets} from "../lib/sourceText.ts";

export const LINE_HEIGHT = 20;

export type JumpRequest = {range: SourceRange; nonce: number};

type EditorProps = {
	value: string;
	onChange: (value: string) => void;
	readOnly: boolean;
	/** Id of the text that says how to enable editing. */
	describedBy: string;
	/** The Tab key indents instead of moving the focus. */
	tabIndents: boolean;
	/** Diagnostics located in this text. */
	diagnostics: StyleDiagnostic[];
	jump: JumpRequest | null;
	onDiagnosticClick: (diagnostic: StyleDiagnostic) => void;
};

const SEVERITY_ICON = {error: "⛔", warning: "⚠", info: "ℹ"} as const;

function diagnosticsByLine(diagnostics: StyleDiagnostic[]) {
	const byLine = new Map<number, StyleDiagnostic[]>();
	for (const diagnostic of diagnostics) {
		const line = diagnostic.source?.start.line;
		if (line === undefined) {
			continue;
		}
		byLine.set(line, [...(byLine.get(line) ?? []), diagnostic]);
	}
	return byLine;
}

/** Character range of a diagnostic on one line, for the squiggle underlay. */
function squiggleOnLine(
	diagnostic: StyleDiagnostic,
	line: number,
	text: string,
): [number, number] | null {
	const range = diagnostic.source;
	if (!range || line < range.start.line || line > range.end.line) {
		return null;
	}
	const start = line === range.start.line ? range.start.column - 1 : 0;
	const end = line === range.end.line ? range.end.column - 1 : text.length;
	return end > start ? [start, Math.min(end, text.length)] : null;
}

export default function Editor({
	value,
	onChange,
	readOnly,
	describedBy,
	tabIndents,
	diagnostics,
	jump,
	onDiagnosticClick,
}: EditorProps) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const underlayRef = useRef<HTMLDivElement>(null);
	const badgesRef = useRef<HTMLDivElement>(null);
	const gutterRef = useRef<HTMLDivElement>(null);
	const [flashLine, setFlashLine] = useState<number | null>(null);

	const lines = useMemo(() => value.split("\n"), [value]);
	const byLine = useMemo(() => diagnosticsByLine(diagnostics), [diagnostics]);

	const syncScroll = useCallback(() => {
		const textarea = textareaRef.current;
		if (!textarea) {
			return;
		}
		const transform = `translate(${-textarea.scrollLeft}px, ${-textarea.scrollTop}px)`;
		for (const layer of [underlayRef.current, badgesRef.current]) {
			if (layer) {
				layer.style.transform = transform;
			}
		}
		if (gutterRef.current) {
			gutterRef.current.style.transform = `translateY(${-textarea.scrollTop}px)`;
		}
	}, []);

	useEffect(() => {
		const textarea = textareaRef.current;
		if (!jump || !textarea) {
			return;
		}
		const {start, end} = rangeOffsets(textarea.value, jump.range);
		textarea.focus();
		textarea.setSelectionRange(start, end, "forward");
		textarea.scrollTop = Math.max(
			0,
			(jump.range.start.line - 1) * LINE_HEIGHT -
				textarea.clientHeight / 3,
		);
		syncScroll();
		setFlashLine(jump.range.start.line);
		const timer = setTimeout(() => setFlashLine(null), 1600);
		return () => clearTimeout(timer);
	}, [jump, syncScroll]);

	const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (
			!tabIndents ||
			readOnly ||
			event.key !== "Tab" ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}
		event.preventDefault();
		const textarea = event.currentTarget;
		textarea.setRangeText(
			"\t",
			textarea.selectionStart,
			textarea.selectionEnd,
			"end",
		);
		onChange(textarea.value);
	};

	return (
		<div className="editor" data-testid="editor">
			<div className="editor-gutter" aria-hidden="true">
				<div ref={gutterRef} className="editor-gutter-lines">
					{lines.map((_, index) => {
						const lineDiagnostics = byLine.get(index + 1);
						const severity = lineDiagnostics?.some(
							(d) => d.severity === "error",
						)
							? "error"
							: lineDiagnostics
								? "warning"
								: undefined;
						return (
							<div
								key={index}
								className={`gutter-line${severity ? ` gutter-${severity}` : ""}`}
							>
								{index + 1}
							</div>
						);
					})}
				</div>
			</div>
			<div className="editor-main">
				<div
					ref={underlayRef}
					className="editor-underlay"
					aria-hidden="true"
				>
					{lines.map((text, index) => {
						const line = index + 1;
						const squiggles = (byLine.size ? diagnostics : [])
							.map(
								(d) =>
									[d, squiggleOnLine(d, line, text)] as const,
							)
							.filter(
								(
									entry,
								): entry is readonly [
									StyleDiagnostic,
									[number, number],
								] => entry[1] !== null,
							);
						const first = squiggles[0];
						return (
							<div
								key={index}
								className={`underlay-line${flashLine === line ? " is-flash" : ""}`}
							>
								{first ? (
									<>
										{text.slice(0, first[1][0])}
										<span
											className={`squiggle squiggle-${first[0].severity}`}
										>
											{text.slice(
												first[1][0],
												first[1][1],
											)}
										</span>
										{text.slice(first[1][1])}
									</>
								) : (
									text || " "
								)}
							</div>
						);
					})}
				</div>
				<div ref={badgesRef} className="editor-badges">
					{lines.map((text, index) => {
						const lineDiagnostics = byLine.get(index + 1);
						return (
							<div key={index} className="badge-line">
								<span className="badge-ghost">{text}</span>
								{lineDiagnostics?.map((diagnostic, i) => (
									<button
										key={i}
										type="button"
										className={`inline-badge inline-${diagnostic.severity}`}
										data-testid="inline-diagnostic"
										data-code={diagnostic.code}
										data-line={index + 1}
										title={diagnostic.message}
										onClick={() =>
											onDiagnosticClick(diagnostic)
										}
									>
										{SEVERITY_ICON[diagnostic.severity]}{" "}
										{diagnostic.code}
									</button>
								))}
							</div>
						);
					})}
				</div>
				<textarea
					ref={textareaRef}
					className="editor-textarea"
					data-testid="scss-editor"
					aria-label="SCSS source of the playground style"
					aria-describedby={describedBy}
					value={value}
					readOnly={readOnly}
					spellCheck={false}
					autoCapitalize="off"
					autoComplete="off"
					autoCorrect="off"
					wrap="off"
					onChange={(event) => onChange(event.target.value)}
					onKeyDown={onKeyDown}
					onScroll={syncScroll}
				/>
			</div>
		</div>
	);
}
