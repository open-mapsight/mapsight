import {useMemo, useState} from "react";

import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const guides = {
	coffee: ["Espresso bar", "Roastery", "Courtyard café"],
	vinyl: ["Rare grooves", "Jazz cellar", "Record fair"],
	books: ["Art books", "Second hand", "Poetry room"],
};
type Guide = keyof typeof guides;
const locations = [
	[10.5198, 52.2645],
	[10.524, 52.2663],
	[10.528, 52.2628],
] as const;

// Register this named export in the CMS component library.
export function WeekendMap({guide, zoom}: {guide: Guide; zoom: number}) {
	const config = useMemo(() => {
		const points = locations.map(([lon, lat], index) =>
			pt(String(index + 1), lon, lat, {
				markerCaption: guides[guide][index],
				mapsightIconId: `${guide[0]!.toUpperCase()}${index + 1}/#9f1239`,
			}),
		);
		return {
			...map(
				{
					osm: baseOsmLayer(),
					stops: interactiveFeatures("stops", true),
				},
				bsView(zoom, 12, 18, [10.524, 52.2645]),
			),
			...features({stops: plain(fc(points))}),
		};
	}, [guide, zoom]);

	return (
		<figure className="flex flex-1 flex-col">
			<div className="min-h-[320px] flex-1 overflow-hidden rounded-xl border border-rose-100">
				<Instance
					styleFunction={examplesStyle}
					baseMapsightConfig={config}
					createOptions={embedOptions}
				>
					<MapsightMap mapTitle={`Weekend guide to ${guide}`} />
				</Instance>
			</div>
			<figcaption className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
				<span>{guides[guide].join("  ·  ")}</span>
				<a href="https://www.openstreetmap.org/copyright">
					© OpenStreetMap contributors
				</a>
			</figcaption>
		</figure>
	);
}

export default function CmsSnippetEmbedFactoryDemo() {
	const [guide, setGuide] = useState<Guide>("coffee");
	const [zoom, setZoom] = useState(15);
	const [copied, setCopied] = useState("");
	const snippet = `<WeekendMap guide="${guide}" zoom={${zoom}} />`;

	async function copySnippet() {
		try {
			// eslint-disable-next-line n/no-unsupported-features/node-builtins -- Browser Clipboard API
			await window.navigator.clipboard.writeText(snippet);
			setCopied(snippet);
		} catch {
			setCopied("manual");
		}
	}

	return (
		<div className="flex h-full min-h-[530px] flex-col gap-4 bg-rose-50/60 p-5 text-slate-900">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="font-serif text-3xl italic">The weekend edit</h2>
				<div className="flex flex-wrap gap-3 text-sm font-semibold">
					<label>
						Guide
						<select
							className="ml-2 rounded-md border border-rose-200 bg-white p-2 capitalize"
							value={guide}
							onChange={(event) =>
								setGuide(event.target.value as Guide)
							}
						>
							{Object.keys(guides).map((id) => (
								<option key={id}>{id}</option>
							))}
						</select>
					</label>
					<label>
						Zoom
						<select
							className="ml-2 rounded-md border border-rose-200 bg-white p-2"
							value={zoom}
							onChange={(event) =>
								setZoom(Number(event.target.value))
							}
						>
							{[13, 14, 15, 16].map((level) => (
								<option key={level}>{level}</option>
							))}
						</select>
					</label>
				</div>
			</header>
			<WeekendMap guide={guide} zoom={zoom} />
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950 p-4 text-sm text-rose-200">
				<label className="min-w-0 flex-1">
					Article JSX · WeekendMap
					<input
						className="mt-1 block w-full font-mono text-sm text-white"
						readOnly
						value={snippet}
						onFocus={(event) => event.target.select()}
					/>
				</label>
				<button
					type="button"
					className="rounded-md bg-rose-100 px-3 py-2 font-semibold text-rose-950"
					onClick={() => void copySnippet()}
				>
					{copied === snippet ? "Copied" : "Copy JSX"}
				</button>
				{copied === "manual" && (
					<span role="status">
						Select the snippet and copy it manually.
					</span>
				)}
			</div>
		</div>
	);
}
