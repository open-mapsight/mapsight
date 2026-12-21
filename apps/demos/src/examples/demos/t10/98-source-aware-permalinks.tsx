import {useEffect} from "react";
import {useSelector, useStore} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {resolveFeaturePermalink} from "@mapsight/ui/feature-permalink";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";
import {
	applyFeatureSourceReveal,
	parseFeatureSourceSearchParam,
} from "@mapsight/ui/plugins/common/reveal-feature-source";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";

import type {EnhancedStore} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const day = pt("courtyard", 10.522, 52.266, {
	name: "Courtyard stage",
	mapsightIconId: "D/#fbbf24",
	markerCaption: "Courtyard",
	source: "day",
});
const night = pt("rooftop", 10.527, 52.264, {
	name: "Rooftop sessions",
	mapsightIconId: "N/#4338ca",
	markerCaption: "Rooftop",
	source: "night",
});
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			day: interactiveFeatures("day", true),
			night: interactiveFeatures("night", false),
		},
		bsView(15, 11, 18, [10.5245, 52.265]),
	),
	...features({day: plain(fc([day])), night: plain(fc([night]))}),
};

function FestivalLinks() {
	const store = useStore() as EnhancedStore;
	const {select} = useFeatureSelection();
	const selected = useSelector(selectedFeatureSelector);
	const [showNight, setShowNight] = useLayerVisibility("night");

	useEffect(() => {
		const search = window.location.search;
		const id = new URLSearchParams(search).get("feature");
		const featureId = id === night.id ? night.id : day.id;
		const sourceId = parseFeatureSourceSearchParam(search);
		const stop = applyFeatureSourceReveal(store, {sourceId, featureId});
		select(featureId);
		return stop;
	}, [select, store]);

	const href =
		selected &&
		resolveFeaturePermalink(selected, {
			featureSourceId: String(selected.properties.source),
			impliedFeatureSourceIds: ["day"],
		});
	return (
		<div className="flex h-full min-h-[510px] flex-col bg-indigo-950 text-white">
			<header className="flex flex-wrap items-center gap-3 p-4">
				<h2 className="mr-auto text-xl font-bold max-sm:w-full">
					One festival, two stages
				</h2>
				{[day, night].map((stage) => (
					<button
						type="button"
						className="rounded-full border border-indigo-300 px-3 py-2 text-sm aria-pressed:bg-amber-300 aria-pressed:text-slate-950"
						key={stage.id}
						aria-pressed={selected?.id === stage.id}
						onClick={() => {
							setShowNight(stage === night);
							select(stage.id);
						}}
					>
						{String(stage.properties.name)}
					</button>
				))}
			</header>
			<MapFrame className="min-h-72 flex-1" mapTitle="Festival stages" />
			<footer className="space-y-2 p-4 text-sm">
				<p>
					{showNight ? "Night stage visible" : "Day programme only"} ·
					The day layer loads by default. A night link includes its
					source.
				</p>
				{href && (
					<a
						className="block font-mono text-xs break-all text-amber-200 underline"
						target="_blank"
						rel="noopener noreferrer"
						href={href}
					>
						{href} ↗
					</a>
				)}
			</footer>
		</div>
	);
}

export default function SourceAwarePermalinksDemo() {
	return (
		<Instance
			styleFunction={examplesStyle}
			baseMapsightConfig={config}
			createOptions={embedOptions}
		>
			<FestivalLinks />
		</Instance>
	);
}
