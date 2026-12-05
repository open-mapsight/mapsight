import {useCallback, useEffect, useMemo, useRef, useState} from "react";

import type {
	SourceRange,
	StyleDiagnostic,
} from "@mapsight/vector-style-compiler";

import CodePanel from "./components/CodePanel.tsx";
import Editor, {type JumpRequest} from "./components/Editor.tsx";
import Inspector from "./components/Inspector.tsx";
import MapView from "./components/MapView.tsx";
import ProblemsPanel from "./components/ProblemsPanel.tsx";
import initialSource from "./fixtures/playground.scss?raw";
import {
	type CompileOutcome,
	type LoadedStyle,
	compileAndLoad,
} from "./lib/compileClient.ts";
import {
	type FeatureState,
	createPlaygroundFeatures,
} from "./lib/playgroundMap.ts";
import type {CompileFailure} from "./lib/protocol.ts";

const SOURCE_NAME = "playground.scss";
const COMPILE_DELAY_MS = 250;

type Tab = "inspector" | "code";

export default function App() {
	const features = useMemo(() => createPlaygroundFeatures(), []);
	const [source, setSource] = useState(initialSource);
	const [loaded, setLoaded] = useState<LoadedStyle | null>(null);
	const [failure, setFailure] = useState<CompileFailure | null>(null);
	// Source text of the last finished compile request.
	const [settledSource, setSettledSource] = useState<string | null>(null);
	const compiling = settledSource !== source;
	const [requestError, setRequestError] = useState<string | null>(null);
	const [states, setStates] = useState<Record<string, FeatureState>>({});
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [inspectedId, setInspectedId] = useState<string | null>(null);
	const [tab, setTab] = useState<Tab>("inspector");
	const [jump, setJump] = useState<JumpRequest | null>(null);
	const requestCounter = useRef(0);

	useEffect(() => {
		const requestId = ++requestCounter.current;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			compileAndLoad(source, controller.signal)
				.then((outcome: CompileOutcome) => {
					if (requestId !== requestCounter.current) {
						return;
					}
					setRequestError(null);
					if (outcome.ok) {
						setLoaded(outcome.loaded);
						setFailure(null);
					} else {
						setFailure(outcome.failure);
					}
				})
				.catch((error: unknown) => {
					if (
						requestId === requestCounter.current &&
						!controller.signal.aborted
					) {
						setRequestError(String(error));
					}
				})
				.finally(() => {
					if (requestId === requestCounter.current) {
						setSettledSource(source);
					}
				});
		}, COMPILE_DELAY_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [source]);

	const diagnostics: StyleDiagnostic[] = useMemo(
		() =>
			failure ? [failure.error] : (loaded?.provenance.diagnostics ?? []),
		[failure, loaded],
	);
	const editorDiagnostics = useMemo(
		() => diagnostics.filter((d) => d.source?.source === SOURCE_NAME),
		[diagnostics],
	);

	const effectiveStates = useMemo(() => {
		const result = {...states};
		if (hoveredId && (result[hoveredId] ?? "normal") === "normal") {
			result[hoveredId] = "highlight";
		}
		return result;
	}, [states, hoveredId]);

	const jumpTo = useCallback((range: SourceRange) => {
		setJump((previous) => ({range, nonce: (previous?.nonce ?? 0) + 1}));
	}, []);

	const select = useCallback((id: string | null) => {
		setStates((previous) => {
			const next: Record<string, FeatureState> = {};
			for (const [key, value] of Object.entries(previous)) {
				next[key] = value === "select" ? "normal" : value;
			}
			if (id) {
				next[id] = "select";
			}
			return next;
		});
		if (id) {
			setInspectedId(id);
			setTab("inspector");
		}
	}, []);

	const inspected = features.find((f) => f.id === inspectedId) ?? null;
	const revision = loaded?.result.revision ?? 0;

	return (
		<div
			className="app"
			data-testid="app"
			data-revision={revision}
			data-compiling={compiling ? "true" : "false"}
			data-compile-status={failure ? "error" : loaded ? "ok" : "pending"}
		>
			<header className="topbar">
				<div className="brand">
					<span className="brand-mark" aria-hidden="true" />
					<div>
						<h1>Vector style playground</h1>
						<p>
							Mapsight vector style compiler · diagnostics &amp;
							rule inspector
						</p>
					</div>
				</div>
				<div className="status" data-testid="compile-status">
					{compiling ? (
						<span className="status-pill is-busy">compiling…</span>
					) : failure ? (
						<span className="status-pill is-error">
							compile error
						</span>
					) : (
						<span className="status-pill is-ok">compiled</span>
					)}
					{loaded && (
						<span className="status-meta">
							rev {revision} · Sass{" "}
							{loaded.result.timings.sassMs.toFixed(1)} ms ·
							compile {loaded.result.timings.compileMs.toFixed(1)}{" "}
							ms
						</span>
					)}
				</div>
			</header>

			<main className="workspace">
				<section className="pane pane-editor" aria-label="Style source">
					<header className="panel-header">
						<h2>{SOURCE_NAME}</h2>
						<span className="muted">edit to recompile</span>
					</header>
					<Editor
						value={source}
						onChange={setSource}
						diagnostics={editorDiagnostics}
						jump={jump}
						onDiagnosticClick={(d) => d.source && jumpTo(d.source)}
					/>
					{(failure || requestError) && (
						<div
							className="banner banner-error"
							role="alert"
							data-testid="compile-error"
						>
							{requestError ?? failure?.error.message}
							{failure &&
								loaded &&
								" The map shows the last successful revision."}
						</div>
					)}
					<ProblemsPanel diagnostics={diagnostics} onJump={jumpTo} />
				</section>

				<section className="pane pane-right">
					<MapView
						features={features}
						styleFunction={loaded?.styleFunction ?? null}
						revision={revision}
						states={effectiveStates}
						selectedId={
							Object.entries(states).find(
								([, value]) => value === "select",
							)?.[0] ?? null
						}
						onHover={setHoveredId}
						onSelect={select}
					/>

					<div
						className="tabs"
						role="tablist"
						aria-label="Debugger panels"
					>
						<button
							type="button"
							role="tab"
							aria-selected={tab === "inspector"}
							className={tab === "inspector" ? "is-active" : ""}
							data-testid="tab-inspector"
							onClick={() => setTab("inspector")}
						>
							Rule inspector
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={tab === "code"}
							className={tab === "code" ? "is-active" : ""}
							data-testid="tab-code"
							onClick={() => setTab("code")}
						>
							Generated JS
						</button>
					</div>
					<div className="tab-panel">
						{tab === "inspector" &&
							(inspected && loaded ? (
								<Inspector
									feature={inspected}
									state={
										effectiveStates[inspected.id] ??
										"normal"
									}
									onStateChange={(state) =>
										setStates((previous) => ({
											...previous,
											[inspected.id]: state,
										}))
									}
									styleFunction={loaded.styleFunction}
									provenance={loaded.provenance}
									sourceName={SOURCE_NAME}
									onJump={jumpTo}
								/>
							) : (
								<div
									className="empty-state"
									data-testid="inspector-empty"
								>
									<h2>Why did this draw that way?</h2>
									<p>
										Click a feature on the map (or in the
										legend) to see the matched selectors,
										winning and overridden declarations and
										their SCSS lines.
									</p>
								</div>
							))}
						{tab === "code" && loaded && (
							<CodePanel result={loaded.result} />
						)}
					</div>
				</section>
			</main>
		</div>
	);
}
