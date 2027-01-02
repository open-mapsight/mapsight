import {useState} from "react";

import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {mapsightConfigSchema} from "@mapsight/ui/config/schema/index";
import {formatZodError} from "@mapsight/ui/config/schema/validate";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const markets = fc([
	pt("north", 10.522, 52.266, {
		mapsightIconId: "N/#7e22ce",
		markerCaption: "North yard",
	}),
	pt("south", 10.525, 52.2635, {
		mapsightIconId: "S/#7e22ce",
		markerCaption: "South yard",
	}),
]);
const initial = JSON.stringify(
	{
		type: "VectorLayer",
		metaData: {title: "Night markets"},
		options: {visible: true},
	},
	null,
	2,
);

function review(text: string) {
	try {
		const layer: unknown = JSON.parse(text);
		const result = mapsightConfigSchema.safeParse({
			map: {layers: {markets: layer}},
		});
		if (!result.success) return {error: formatZodError(result.error)};
		const checked = result.data.map?.layers?.markets;
		// Only the label and visibility are editable. Keep the source and style local.
		const title = checked?.metaData?.title ?? "Markets";
		const visible = checked?.options?.visible ?? true;
		return {
			title,
			visible,
			config: {
				...map(
					{
						osm: baseOsmLayer(),
						markets: interactiveFeatures("markets", visible, {
							title,
						}),
					},
					bsView(15, 11, 18, [10.5235, 52.265]),
				),
				...features({markets: plain(markets)}),
			},
		};
	} catch {
		return {error: "Check the JSON syntax."};
	}
}

export default function CmsConfigReviewDemo() {
	const [text, setText] = useState(initial);
	const [preview, setPreview] = useState(() => review(initial));
	const [error, setError] = useState("");
	function apply(next: string) {
		const result = review(next);
		setError(result.error ?? "");
		if (result.config) setPreview(result);
	}

	return (
		<div className="grid min-h-full grid-cols-[repeat(auto-fit,minmax(min(100%,305px),1fr))] text-slate-900">
			<section className="flex flex-col justify-center gap-4 bg-violet-50 p-5 md:p-8">
				<h2 className="text-xl font-semibold">Review a map block</h2>
				<label className="text-sm">
					Edit the layer title or visibility.
					<textarea
						className="mt-3 block w-full rounded-lg bg-slate-950 p-4 font-mono text-sm text-violet-100 md:min-h-[290px] md:text-base"
						rows={10}
						value={text}
						onChange={(event) => setText(event.target.value)}
						spellCheck={false}
					/>
				</label>
				<div className="flex flex-wrap gap-2 text-sm font-semibold">
					<button
						type="button"
						className="rounded-lg bg-violet-800 px-3 py-2 text-white"
						onClick={() => apply(text)}
					>
						Apply draft
					</button>
					<button
						type="button"
						className="rounded-lg border border-violet-300 px-3 py-2"
						onClick={() => {
							const invalid = initial.replace("true", '"yes"');
							setText(invalid);
							apply(invalid);
						}}
					>
						Try an invalid value
					</button>
					<button
						type="button"
						onClick={() => {
							setText(initial);
							apply(initial);
						}}
					>
						Reset
					</button>
				</div>
				<p
					role="status"
					className={
						error
							? "text-sm text-red-800"
							: "text-sm text-emerald-800"
					}
				>
					{error || "The preview shows the last valid layer."}
				</p>
			</section>
			{preview.config && (
				<section className="relative min-h-80">
					<Instance
						styleFunction={examplesStyle}
						baseMapsightConfig={preview.config}
						createOptions={embedOptions}
					>
						<MapsightMap mapTitle={preview.title} />
					</Instance>
					<h3 className="absolute top-3 left-3 max-w-[90%] rounded-lg bg-white px-3 py-2 text-sm font-semibold break-words shadow">
						{preview.title} ·{" "}
						{preview.visible ? "Visible" : "Hidden"}
					</h3>
					<a
						className="absolute right-0 bottom-0 bg-white/95 px-2 text-xs"
						href="https://www.openstreetmap.org/copyright"
					>
						© OpenStreetMap contributors
					</a>
				</section>
			)}
		</div>
	);
}
