import "./gallery.css";

import {useEffect, useRef} from "react";
import {Link, useLocation, useSearchParams} from "react-router-dom";

import {type ExampleMeta, TRACKS} from "../shared/types.ts";
import {browse, components, packages} from "./browse.ts";
import {ExampleIllustration} from "./example-illustration.tsx";

const topics = [
	{id: "", label: "All topics"},
	...TRACKS.map(({id, shortLabel}) => ({id, label: shortLabel})),
];

function ExampleCard({
	meta,
	list,
	search,
}: {
	meta: ExampleMeta;
	list: boolean;
	search: string;
}) {
	const url = `/examples/${meta.slug}`;
	const api = meta.apis.find(
		(name) =>
			name.length <= 31 &&
			!name.endsWith("Props") &&
			!name.startsWith("v8_"),
	);
	return (
		<article className="ex-item">
			<Link
				id={"example-" + meta.id}
				className="ex-card"
				to={url}
				state={search}
			>
				{!list && (
					<div className="ex-art">
						<ExampleIllustration meta={meta} preview />
					</div>
				)}
				<div className="ex-caption">
					<h3>{meta.featureFocus}</h3>
					<p>{meta.title}</p>
				</div>
			</Link>
			<Link
				className="ex-quick-code"
				to={url + "?tab=code"}
				state={search}
				aria-label={`View code for ${meta.featureFocus}${api ? " using " + api : ""}`}
			>
				<svg
					width="16"
					height="16"
					viewBox="0 0 20 20"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.7"
					aria-hidden="true"
				>
					<path d="m6 5-5 5 5 5m8-10 5 5-5 5M12 2 8 18" />
				</svg>
				<code>{api ?? "View code"}</code>
			</Link>
		</article>
	);
}

export default function ExamplesGalleryPage() {
	const [params, setParams] = useSearchParams();
	const location = useLocation();
	const state: unknown = location.state;
	const searchRef = useRef<HTMLInputElement>(null);
	const resultsRef = useRef<HTMLDivElement>(null);
	const {query, topic, component, pkg, results, visible} = browse(params);
	const list = params.get("view") === "list";
	const filtered = topic || pkg || query || component;

	useEffect(() => {
		const title = document.title;
		document.title = "Mapsight examples";
		return () => {
			document.title = title;
		};
	}, []);

	useEffect(() => {
		if (typeof state === "number") {
			const card = document.getElementById("example-" + state);
			card?.focus({preventScroll: true});
			card?.scrollIntoView({block: "center"});
		}
	}, [state]);

	function update(key: string, value: string) {
		// The topic menu stays visible while scrolling through a long grid.
		const resultsTop = resultsRef.current?.getBoundingClientRect().top;
		if (key === "track" && resultsTop !== undefined && resultsTop < 0) {
			window.scrollBy(0, resultsTop - 20);
		}
		const next = new URLSearchParams(params);
		if (value) next.set(key, value);
		else next.delete(key);
		setParams(next, {replace: true});
	}

	// React Router updates search parameters in a transition. Keep the DOM
	// input responsive while typing, then sync resets and history navigation.
	useEffect(() => {
		const input = searchRef.current;
		if (input && input !== document.activeElement) input.value = query;
	}, [query]);

	useEffect(() => {
		const focusSearch = (event: KeyboardEvent) => {
			if (
				event.key !== "/" ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey
			)
				return;
			if (
				event.target instanceof HTMLElement &&
				(event.target.matches("input,textarea,select") ||
					event.target.isContentEditable)
			)
				return;
			event.preventDefault();
			searchRef.current?.focus();
		};
		window.addEventListener("keydown", focusSearch);
		return () => window.removeEventListener("keydown", focusSearch);
	}, []);

	return (
		<div className="ex-page ex-gallery">
			<header className="ex-heading">
				<h1>Examples</h1>
				<div className="ex-search">
					<svg
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						aria-hidden="true"
					>
						<circle cx="10" cy="10" r="7" />
						<path d="m15 15 6 6" />
					</svg>
					<input
						ref={searchRef}
						type="search"
						aria-label="Search examples"
						aria-keyshortcuts="/"
						defaultValue={query}
						onChange={(e) => update("q", e.target.value)}
						placeholder="Search features, components or APIs"
					/>
					{!query && <kbd aria-hidden="true">/</kbd>}
				</div>
				<select
					className="ex-package"
					aria-label="Filter by package"
					value={pkg}
					onChange={(e) => update("pkg", e.target.value)}
				>
					<option value="">All packages</option>
					{packages.map((name) => (
						<option key={name}>{name}</option>
					))}
				</select>
			</header>

			<div className="ex-browser">
				<aside className="ex-topics" aria-label="Filter by topic">
					<h2>Topics</h2>
					{topics.map(({id, label}) => (
						<button
							key={id}
							type="button"
							aria-pressed={topic === id}
							onClick={() => update("track", id)}
						>
							{label}
							<span>
								{id
									? results.filter(
											(meta) => meta.track === id,
										).length
									: results.length}
							</span>
						</button>
					))}
				</aside>

				<div className="ex-results" ref={resultsRef}>
					<div className="ex-filters">
						<select
							aria-label="Filter by topic"
							className="ex-topic-select"
							value={topic}
							onChange={(e) => update("track", e.target.value)}
						>
							{topics.map(({id, label}) => (
								<option key={id} value={id}>
									{label}
								</option>
							))}
						</select>
						<div
							className="ex-components"
							role="group"
							aria-label="UI components"
						>
							{components.map(({id, label}) => (
								<button
									type="button"
									key={id}
									aria-pressed={component?.id === id}
									onClick={() =>
										update(
											"component",
											component?.id === id ? "" : id,
										)
									}
								>
									{label}
								</button>
							))}
						</div>
					</div>
					<div className="ex-results-bar">
						<p role="status">
							{visible.length}{" "}
							{visible.length === 1 ? "example" : "examples"}
						</p>
						{filtered && (
							<button
								type="button"
								className="ex-link"
								onClick={() =>
									setParams(list ? {view: "list"} : {}, {
										replace: true,
									})
								}
							>
								Clear filters
							</button>
						)}
						<div
							className="ex-toggle"
							role="group"
							aria-label="View layout"
						>
							<button
								type="button"
								aria-pressed={!list}
								onClick={() => update("view", "")}
							>
								<svg
									aria-hidden="true"
									width="14"
									height="14"
									viewBox="0 0 14 14"
									fill="currentColor"
								>
									<path d="M0 0h6v6H0zM8 0h6v6H8zM0 8h6v6H0zM8 8h6v6H8z" />
								</svg>
								Grid
							</button>
							<button
								type="button"
								aria-pressed={list}
								onClick={() => update("view", "list")}
							>
								<svg
									aria-hidden="true"
									width="14"
									height="14"
									viewBox="0 0 14 14"
									fill="currentColor"
								>
									<path d="M0 1h14v2H0zM0 6h14v2H0zM0 11h14v2H0z" />
								</svg>
								List
							</button>
						</div>
					</div>

					{!visible.length && (
						<div className="ex-empty">
							<h2>No matching examples</h2>
							<p>Try another search or clear the filters.</p>
						</div>
					)}
					{TRACKS.map(({id, shortLabel}) => {
						const group = visible.filter(
							(meta) => meta.track === id,
						);
						if (!group.length) return null;
						return (
							<section key={id} className="ex-group">
								<h2>{shortLabel}</h2>
								<div className={list ? "ex-list" : "ex-grid"}>
									{group.map((meta) => (
										<ExampleCard
											key={meta.id}
											meta={meta}
											list={list}
											search={location.search}
										/>
									))}
								</div>
							</section>
						);
					})}
				</div>
			</div>
		</div>
	);
}
