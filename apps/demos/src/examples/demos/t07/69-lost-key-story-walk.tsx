import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";

import "./panel.css";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

// Mapsight handles these buttons inside trusted feature descriptions.
function choice(id: string, label: string) {
	return `<button type="button" class="js-ms3-feature-link--map" data-ms3-feature="${id}">${label} →</button>`;
}

const chapters = fc([
	pt("key", 10.522, 52.266, {
		name: "A brass key",
		mapsightIconId: "fa-key/#b45309",
		description: `<p>You find a key on a café table. A tiny crow is stamped on one side, a leaf on the other.</p>
			${choice("crow", "Follow the crow")} ${choice("tree", "Look for the leaf")}`,
	}),
	pt("crow", 10.529, 52.271, {
		name: "The collector",
		mapsightIconId: "fa-crow/#4338ca",
		description: `<p>The crow drops a silver button. A trail of buttons crosses the river.</p>
			${choice("bridge", "Cross the bridge")} ${choice("tree", "Search the trees")}`,
	}),
	pt("tree", 10.517, 52.27, {
		name: "The oldest elm",
		mapsightIconId: "fa-tree/#047857",
		description: `<p>Someone has carved a picture of a bridge into the trunk. Beneath it are two words. “Third railing.”</p>
			${choice("bridge", "Try the railing")} ${choice("crow", "Ask the crow")}`,
	}),
	pt("bridge", 10.536, 52.265, {
		name: "The lock",
		mapsightIconId: "fa-bridge-water/#0369a1",
		description: `<p>The key opens a little box full of lost buttons. You slip yours inside and leave the key for the next visitor.</p>
			${choice("key", "Take another path")}`,
	}),
]);

const sources = config.features({chapters: plain(chapters)});
const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			chapters: interactiveFeatures("chapters", true, {}, "features", {
				fitFeaturesInViewSelections: ["select"],
				fitFeaturesInViewOptions: {
					duration: 500,
					maxZoom: 15,
					skipIfInView: false,
				},
			}),
		},
		bsView(15, 11, 18, [10.526, 52.268]),
	),
	...sources,
	featureSelections: {
		...sources.featureSelections,
		select: {max: 1, features: ["key"]},
	},
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: createMapPlugins(),
	uiState: {
		view: "desktop",
		map: {show: true},
		searchInMap: false,
		pageTitle: {show: false},
	},
};

function StoryHeader() {
	const {select} = useFeatureSelection();
	return (
		<div className="flex items-center justify-between gap-3 bg-violet-950 px-4 py-3 text-white">
			<strong className="font-serif text-lg">
				The key with two faces
			</strong>
			<button
				type="button"
				className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-violet-950"
				onClick={() => select("key")}
			>
				Start again
			</button>
		</div>
	);
}

export default function LostKeyDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<style>{`.lost-key .js-ms3-feature-link--map {display: block; color: #5b21b6; background: #ede9fe; border-radius: 8px; padding: 10px 14px; margin-top: 8px; cursor: pointer}`}</style>
			<StoryHeader />
			<div className="t07-places lost-key">
				<App />
			</div>
		</Instance>
	);
}
