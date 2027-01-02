import {useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import PlaceOgCard, {
	PLACE_OG_CARD_HEIGHT,
	PLACE_OG_CARD_WIDTH,
} from "@mapsight/ui/components/place-og-card";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import {buildPlacePageMeta} from "@mapsight/ui/page-meta/place";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const places = fc([
	pt("castle", 10.5236, 52.2649, {
		name: "Burg Dankwarderode",
		description: "Medieval architecture on Burgplatz.",
		mapsightIconId: "B/#9f1239",
		schema: {"@type": "LandmarksOrHistoricalBuildings"},
	}),
	pt("museum", 10.5312, 52.2648, {
		name: "Herzog Anton Ulrich-Museum",
		description: "An afternoon with the Old Masters.",
		mapsightIconId: "M/#0e7490",
		schema: {"@type": "Museum"},
	}),
	pt("theatre", 10.5324, 52.2671, {
		name: "Staatstheater Braunschweig",
		description: "Opera, drama and dance beside the Oker.",
		mapsightIconId: "S/#6b21a8",
		schema: {"@type": "PerformingArtsTheater"},
	}),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), places: interactiveFeatures("places", true)},
		bsView(15, 11, 18, [10.528, 52.266]),
	),
	...features({places: plain(places)}),
};
const options = {
	...embedOptions,
	reHydratedState: {
		app: {},
		featureSelections: {select: {features: ["castle"]}},
	},
};

function PlaceProof() {
	const {select} = useFeatureSelection();
	const place = useSelector(selectedFeatureSelector);
	const meta =
		place &&
		buildPlacePageMeta(place, {
			location: {origin: "https://city.example", pathname: "/culture"},
			ogImage: `https://city.example/cards/${encodeURIComponent(place.id)}.png`,
		});
	return (
		<div className="flex h-full flex-col gap-3 p-4 text-slate-900">
			<div className="flex flex-wrap gap-2">
				{places.features.map(({id, properties}) => (
					<button
						type="button"
						key={id}
						aria-pressed={place?.id === id}
						onClick={() => select(id)}
						className="rounded-full border border-slate-200 px-3 py-2 text-xs font-semibold aria-pressed:bg-slate-900 aria-pressed:text-white"
					>
						{String(properties.name)}
					</button>
				))}
			</div>
			<div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,290px),1fr))] gap-4">
				<MapFrame
					className="min-h-72 overflow-hidden rounded-xl"
					mapTitle="Cultural venues"
				/>
				{meta ? (
					<section className="min-w-0 space-y-3 overflow-auto">
						<div
							className="overflow-hidden rounded-xl"
							style={{
								containerType: "inline-size",
								aspectRatio:
									PLACE_OG_CARD_WIDTH / PLACE_OG_CARD_HEIGHT,
							}}
						>
							<div
								style={{
									transform: `scale(calc(100cqw / ${PLACE_OG_CARD_WIDTH}px))`,
									transformOrigin: "top left",
								}}
							>
								<PlaceOgCard
									title={meta.og.title}
									wordmark="Culture · Braunschweig"
								/>
							</div>
						</div>
						<p className="text-sm">{meta.og.description}</p>
						<div className="font-mono text-xs break-all text-sky-800">
							{meta.canonicalUrl}
						</div>
						<h3 className="font-semibold">Schema.org JSON-LD</h3>
						<pre className="rounded-lg bg-slate-100 p-3 text-xs break-words whitespace-pre-wrap">
							{JSON.stringify(meta.jsonLd, null, 2)}
						</pre>
					</section>
				) : (
					<p>Pick a venue to inspect its metadata.</p>
				)}
			</div>
		</div>
	);
}

export default function SeoPlaceJsonLdOgCardsDemo() {
	return (
		<Instance
			styleFunction={examplesStyle}
			baseMapsightConfig={config}
			createOptions={options}
		>
			<PlaceProof />
		</Instance>
	);
}
