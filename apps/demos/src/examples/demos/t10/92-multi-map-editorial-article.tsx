import {useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {Heading} from "@mapsight/ui/headings";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const chapters = [
	{
		title: "A morning on the west bank",
		center: [10.517, 52.266],
		places: ["The mill", "Riverside steps", "Market garden"],
		color: "#047857",
	},
	{
		title: "An evening in the east",
		center: [10.532, 52.264],
		places: ["Sculpture court", "Open stage", "Lantern pier"],
		color: "#9d174d",
	},
] as const;

const options: CreateOptions = {
	...embedOptions,
	future: {v8_automaticHeadings: true},
	headings: {baseLevel: 3},
};

function Chapter({title, places, color}: (typeof chapters)[number]) {
	const {select} = useFeatureSelection();
	const selected = useSelector(selectedFeatureSelector);
	return (
		<section className="flex min-w-0 flex-col">
			<Heading className="mb-3 font-serif text-2xl" style={{color}}>
				{title}
			</Heading>
			<div className="min-h-[265px] flex-1 overflow-hidden rounded-lg">
				<MapsightMap mapTitle={title} />
			</div>
			<div className="mt-3 flex flex-wrap gap-2">
				{places.map((place, i) => (
					<button
						key={place}
						type="button"
						aria-pressed={selected?.id === String(i + 1)}
						onClick={() => select(String(i + 1))}
						className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium aria-pressed:bg-slate-900 aria-pressed:text-white"
					>
						{i + 1} · {place}
					</button>
				))}
			</div>
		</section>
	);
}

export default function MultiMapEditorialArticleDemo() {
	return (
		<article className="flex min-h-full flex-col bg-stone-50 p-5 text-slate-900">
			<h2 className="font-serif text-4xl tracking-tight">
				Two banks of the Oker
			</h2>
			<p className="mt-2 mb-5 text-sm">
				Pick one stop on each bank. Both maps remember their own
				selection and zoom.
			</p>
			<div className="grid flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,295px),1fr))] gap-5">
				{chapters.map((chapter) => {
					const [lon, lat] = chapter.center;
					// Both chapters can use the same source name and feature IDs.
					const data = chapter.places.map((name, i) =>
						pt(
							String(i + 1),
							lon + (i - 1) * 0.0033,
							lat + (i === 1 ? 0.0015 : -0.001),
							{name, mapsightIconId: `${i + 1}/${chapter.color}`},
						),
					);
					const config = {
						...map(
							{
								osm: baseOsmLayer(),
								stops: interactiveFeatures("stops", true),
							},
							bsView(15, 12, 18, chapter.center),
						),
						...features({stops: plain(fc(data))}),
					};
					return (
						<Instance
							key={chapter.title}
							baseMapsightConfig={config}
							styleFunction={examplesStyle}
							createOptions={options}
						>
							<Chapter {...chapter} />
						</Instance>
					);
				})}
			</div>
			<a
				className="mt-4 block text-right text-xs"
				href="https://www.openstreetmap.org/copyright"
			>
				© OpenStreetMap contributors
			</a>
		</article>
	);
}
