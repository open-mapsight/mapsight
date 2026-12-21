import "./gallery.css";

import {
	Component,
	type ReactNode,
	Suspense,
	lazy,
	useEffect,
	useState,
} from "react";
import {
	Link,
	Navigate,
	useLocation,
	useParams,
	useSearchParams,
} from "react-router-dom";

import {ALL_EXAMPLES, getExampleBySlug} from "../manifests/index.ts";
import {type ExampleMeta, TRACK_BY_ID} from "../shared/types.ts";
import {browse} from "./browse.ts";
import {
	downloadDemoScaffoldZip,
	loadExampleRawSource,
} from "./scaffold-builder.ts";

const SourceView = lazy(() => import("./source-view.tsx"));

const demos = new Map(
	ALL_EXAMPLES.map((meta) => {
		const Demo = lazy(meta.loader);
		return [meta.slug, <Demo key={meta.id} />] as const;
	}),
);
const views = [
	{id: "demo", name: "Live demo"},
	{id: "code", name: "Code"},
	{id: "setup", name: "Run locally"},
];

class DemoBoundary extends Component<{children: ReactNode}, {error?: Error}> {
	override state: {error?: Error} = {};

	static getDerivedStateFromError(error: Error) {
		return {error};
	}

	override render() {
		if (!this.state.error) return this.props.children;
		return (
			<div className="ex-empty ex-demo-fallback--error" role="alert">
				<h2>Couldn’t load the example</h2>
				<p>{this.state.error.message}</p>
				<button
					type="button"
					className="ex-link"
					onClick={() => window.location.reload()}
				>
					Reload page
				</button>
			</div>
		);
	}
}

function ExampleDetail({meta}: {meta: ExampleMeta}) {
	const [params] = useSearchParams();
	const state: unknown = useLocation().state;
	const gallerySearch =
		typeof state === "string" && state.startsWith("?") ? state : "";
	const tab = params.get("tab") === "scaffold" ? "setup" : params.get("tab");
	const active = views.find(({id}) => id === tab)?.id ?? "demo";
	const sequence = gallerySearch
		? browse(new URLSearchParams(gallerySearch)).visible
		: ALL_EXAMPLES;
	const index = sequence.indexOf(meta);
	const previous = sequence[index - 1];
	const next = sequence[index + 1];
	// Direct links to code should not start a map or request any tiles.
	const [visited, setVisited] = useState(active === "demo");
	if (!visited && active === "demo") setVisited(true);
	const [source, setSource] = useState<string>();
	const [error, setError] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void loadExampleRawSource(meta).then(
			(text) => {
				if (!cancelled) setSource(text);
			},
			() => {
				if (!cancelled) setError(true);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [meta]);

	useEffect(() => {
		window.scrollTo(0, 0);
		const originalTitle = document.title;
		document.title = `${meta.featureFocus} · Mapsight examples`;
		return () => {
			document.title = originalTitle;
		};
	}, [meta]);

	function viewUrl(example: ExampleMeta, view: string) {
		const nextParams = new URLSearchParams(example === meta ? params : "");
		if (view === "demo") nextParams.delete("tab");
		else nextParams.set("tab", view);
		return `/examples/${example.slug}${nextParams.size ? "?" + nextParams.toString() : ""}`;
	}

	return (
		<div className="ex-page ex-detail">
			<nav className="ex-nav" aria-label="Example navigation">
				<Link state={meta.id} to={`/examples${gallerySearch}`}>
					← {gallerySearch ? "Back to results" : "All examples"}
				</Link>
				{previous && (
					<Link
						state={gallerySearch}
						title={previous.featureFocus}
						to={viewUrl(previous, active)}
					>
						← Previous
					</Link>
				)}
				{next && (
					<Link
						state={gallerySearch}
						title={next.featureFocus}
						to={viewUrl(next, active)}
					>
						Next →
					</Link>
				)}
			</nav>
			<header className="ex-heading">
				<div className="ex-kicker">
					<Link to={`/examples?track=${meta.track}`}>
						{TRACK_BY_ID[meta.track].label}
					</Link>
				</div>
				<h1>{meta.featureFocus}</h1>
				<p>{meta.summary}</p>
			</header>

			<div className="ex-toolbar">
				<nav aria-label="Example views" className="ex-views">
					{views.map(({id, name}) => (
						<Link
							key={id}
							state={gallerySearch}
							replace
							to={viewUrl(meta, id)}
							aria-current={active === id ? "page" : undefined}
						>
							{name}
						</Link>
					))}
				</nav>
				<button
					type="button"
					className="ex-btn ex-btn--primary"
					disabled={!source}
					onClick={() =>
						source && downloadDemoScaffoldZip(meta, source)
					}
				>
					<svg
						aria-hidden="true"
						width="16"
						height="16"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.7"
						viewBox="0 0 20 20"
					>
						<path d="M10 2v10m-4-4 4 4 4-4M3 12v5h14v-5" />
					</svg>
					Download project
				</button>
			</div>

			{error && (
				<p role="alert">
					Source unavailable. Reload the page to retry the download.
				</p>
			)}

			{(visited || active === "demo") && (
				<div hidden={active !== "demo"}>
					<div className="ex-demo-frame">
						<div className="ex-demo-stage" data-ms-theme="light">
							<DemoBoundary>
								<Suspense
									fallback={
										<p role="status" className="ex-empty">
											Loading demo…
										</p>
									}
								>
									{demos.get(meta.slug)}
								</Suspense>
							</DemoBoundary>
						</div>
					</div>
					<div className="ex-note">
						<span>{meta.title} · Sample data</span>
						<Link
							to={viewUrl(meta, "code")}
							state={gallerySearch}
							replace
							className="ex-link"
						>
							View source →
						</Link>
					</div>
				</div>
			)}
			{(active === "code" || active === "setup") &&
				!error &&
				(source ? (
					<SourceView
						key={active}
						meta={meta}
						source={source}
						scaffold={active === "setup"}
					/>
				) : (
					<p role="status" className="ex-empty">
						Loading source…
					</p>
				))}
		</div>
	);
}

export default function ExampleDetailPage() {
	const {slug} = useParams();
	const [params] = useSearchParams();
	const meta = getExampleBySlug(slug);
	if (!meta) {
		return (
			<div className="ex-empty">
				<h1>Example not found</h1>
				<Link className="ex-link" to="/examples">
					Browse all examples
				</Link>
			</div>
		);
	}
	if (params.get("tab") === "og")
		return <Navigate to={`/examples/${meta.slug}/og`} replace />;
	// Reset loaded source, download handlers and map state together on navigation.
	return <ExampleDetail key={meta.slug} meta={meta} />;
}
