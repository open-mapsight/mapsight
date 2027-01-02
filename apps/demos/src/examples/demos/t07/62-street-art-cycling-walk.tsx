import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const stops = [
	[
		10.5276,
		52.2647,
		"Pop façade",
		"Count the smiling windows above the timber lane.",
		"#be123c",
	],
	[
		10.5318,
		52.2636,
		"Oker herons",
		"Find the cobalt birds mirrored in the canal.",
		"#b45309",
	],
	[
		10.5241,
		52.2612,
		"Cobalt loom",
		"Follow a single blue thread across the weavers’ wall.",
		"#047857",
	],
	[
		10.5179,
		52.2629,
		"Brass lion",
		"Look behind the metal shutters for the lion’s tail.",
		"#0369a1",
	],
	[
		10.5146,
		52.2669,
		"Rain garden",
		"Imagine the ferns that appear when the concrete gets wet.",
		"#7c3aed",
	],
	[
		10.5204,
		52.2708,
		"Typewriter alley",
		"Read the poem that wraps around the print shop.",
		"#be185d",
	],
	[
		10.5285,
		52.2715,
		"Solar mosaic",
		"Look for a tiny moon among the golden tiles.",
		"#c2410c",
	],
	[
		10.5349,
		52.2676,
		"Neon arch",
		"Stand under the arch to frame the painted curtains.",
		"#0f766e",
	],
] as const;

const murals = fc(
	stops.map(([lon, lat, name, description, color], index) => {
		const number = String(index + 1);
		return pt(number, lon, lat, {
			name: `${number} · ${name}`,
			description,
			mapsightIconId: `${number}/${color}`,
		});
	}),
);

const sources = config.features({murals: plain(murals)});
const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			murals: interactiveFeatures("murals", true, {}, "features", {
				fitFeaturesInViewSelections: ["select"],
				fitFeaturesInViewOptions: {
					duration: 450,
					maxZoom: 15,
					skipIfInView: false,
				},
			}),
		},
		bsView(14, 11, 18, [10.525, 52.2665]),
	),
	...sources,
	featureSelections: {
		...sources.featureSelections,
		select: {max: 1, features: ["1"]},
	},
	...config.featureList("murals", true),
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: createMapPlugins(),
	uiState: {
		view: "mobile",
		embeddedMap: true,
		searchInMap: false,
		pageTitle: {show: false},
		map: {show: true},
		list: {
			show: true,
			cyclingControl: true,
			showSelectedOnly: true,
			detailsInList: true,
			filterControl: false,
			sortControl: false,
		},
	},
};

export default function StreetArtCyclingWalkDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<style>{`.art-walk .ms3-map-wrapper {max-height: 350px}
				.art-walk .ms3-list__item--selected {background: #fff1f2}`}</style>
			<div className="art-walk">
				<App />
			</div>
		</Instance>
	);
}
