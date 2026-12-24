import {useEffect, useMemo, useRef, useState} from "react";

import type {ExampleMeta} from "../shared/types.ts";
import {triggerDownload} from "../shared/zip.ts";
import {buildScaffoldFiles} from "./scaffold-builder.ts";
import {sourceTokens} from "./source-tokens.ts";

function FilePreview({
	path,
	content,
	apis,
}: {
	path: string;
	content: string;
	apis: string[];
}) {
	const [message, setMessage] = useState("");
	const [active, setActive] = useState<number>();
	const marker = useRef<HTMLElement>(null);
	const tokens = useMemo(
		() => sourceTokens(path, content, apis),
		[path, content, apis],
	);
	const links = [...new Set(apis)]
		.map((api) =>
			tokens.findIndex((token) => token.role && token.text === api),
		)
		.filter((index) => index >= 0);
	useEffect(() => {
		marker.current?.scrollIntoView({block: "center", inline: "nearest"});
	}, [active]);
	const numbers = content
		.trimEnd()
		.split("\n")
		.map((_, index) => index + 1);

	async function copy() {
		try {
			// eslint-disable-next-line n/no-unsupported-features/node-builtins -- Browser Clipboard API
			await window.navigator.clipboard.writeText(content);
			setMessage("Copied");
		} catch {
			setMessage(
				"Clipboard unavailable. Select the code and copy it manually.",
			);
		}
	}

	return (
		<div className="ex-source">
			<div className="ex-file-header">
				<strong>{path}</strong>
				<span aria-live="polite">
					{message || `${numbers.length} lines`}
				</span>
				<button
					type="button"
					className="ex-btn"
					onClick={() => void copy()}
				>
					Copy file
				</button>
				<button
					type="button"
					className="ex-btn"
					onClick={() =>
						triggerDownload(
							new Blob([content], {
								type: "text/plain;charset=utf-8",
							}),
							path.split("/").at(-1)!,
						)
					}
				>
					Download .{path.split(".").at(-1)}
				</button>
			</div>
			{links.length > 0 && (
				<div className="ex-jumps">
					Jump to
					{links.map((index) => {
						const token = tokens[index]!;
						return (
							<button
								type="button"
								key={index}
								aria-pressed={active === index}
								aria-label={token.text}
								onClick={() => {
									if (active === index)
										marker.current?.scrollIntoView({
											block: "center",
											inline: "nearest",
										});
									else setActive(index);
								}}
							>
								<span data-api={token.role}>{token.role}</span>
								<code>{token.text}</code>
							</button>
						);
					})}
				</div>
			)}
			{/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- Let keyboard users scroll in both axes. */}
			<pre
				className="ex-code-scroll"
				role="region"
				aria-label={`Source of ${path}`}
				tabIndex={0}
			>
				<span aria-hidden="true">{numbers.join("\n")}</span>
				<code>
					{tokens.map(({text, syntax, role}, i) => {
						if (i === active)
							return (
								<mark key={i} ref={marker}>
									{text}
								</mark>
							);
						if (!syntax && !role) return text;
						return (
							<span
								key={i}
								data-syntax={syntax}
								data-api={role}
								title={role && `Mapsight ${role}`}
							>
								{text}
							</span>
						);
					})}
				</code>
			</pre>
			{/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
		</div>
	);
}

export default function SourceView({
	meta,
	source,
	scaffold,
}: {
	meta: ExampleMeta;
	source: string;
	scaffold: boolean;
}) {
	const files = useMemo(() => {
		const project = buildScaffoldFiles(meta, source);
		if (scaffold) return project;
		return project
			.filter(
				({path}) =>
					(/^src\/[^/]+$/.test(path) &&
						![
							"src/main.tsx",
							"src/msui.scss",
							"src/global.css",
							"src/mock-service-worker.ts",
							"src/osm-tile-url.ts",
						].includes(path)) ||
					(path.startsWith("src/vector-styles/") &&
						path.endsWith(".scss") &&
						!path.endsWith("examples.scss") &&
						!path.endsWith("_common.scss")) ||
					(meta.id === 86 && path.endsWith("_day-night.scss")),
			)
			.map(({path, content}) => ({
				path: path.replace(/^src\/(vector-styles\/examples\/)?/, ""),
				content,
			}));
	}, [meta, source, scaffold]);
	const [index, setIndex] = useState(0);
	const file = files[index]!;
	return (
		<div className="ex-files">
			{scaffold ? (
				<section className="ex-overview">
					<div>
						<h2>Run the Vite project</h2>
						<p>
							Download and unzip the project. With Node.js 24 and
							pnpm installed, run these commands in the project
							folder.
						</p>
						<pre>
							<code>{"pnpm install\npnpm dev"}</code>
						</pre>
					</div>
					<div>
						<h2>Setup notes</h2>
						<ul>
							{meta.scaffoldNotes.map((note) => (
								<li key={note}>{note}</li>
							))}
						</ul>
					</div>
				</section>
			) : null}
			<div className={files.length > 1 ? "ex-file-browser" : undefined}>
				{files.length > 1 && (
					<div
						className="ex-file-picker"
						role="group"
						aria-label="Project files"
					>
						{files.map(({path}, i) => (
							<button
								type="button"
								key={path}
								aria-pressed={i === index}
								onClick={() => setIndex(i)}
							>
								{path}
							</button>
						))}
					</div>
				)}
				<FilePreview
					key={file.path}
					path={file.path}
					content={file.content}
					apis={meta.apis}
				/>
			</div>
		</div>
	);
}
