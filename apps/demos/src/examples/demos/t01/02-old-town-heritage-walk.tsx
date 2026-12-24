import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const stops = [
	[
		10.5179,
		52.2633,
		"Altstadtmarkt",
		"Find the three tiers of the fountain. Which animals guard the water spouts?",
	],
	[
		10.5218,
		52.2619,
		"Kohlmarkt",
		"Look for the outline of the old church traced in the paving stones.",
	],
	[
		10.5238,
		52.265,
		"Burgplatz",
		"Stand beside the lion and compare its silhouette with the castle towers.",
	],
	[
		10.5302,
		52.263,
		"Happy Rizzi House",
		"Count the smiling faces that wrap around the corners of this painted building.",
	],
	[
		10.5335,
		52.2613,
		"Magniviertel",
		"Finish among the timber houses and look for the carved dates above their doors.",
	],
] as const;

const walk = fc(
	stops.map(([lon, lat, name, description], index) =>
		pt(`stop-${index + 1}`, lon, lat, {
			name,
			description,
			mapsightIconId: `${index + 1}/#9d174d`,
		}),
	),
);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			walk: placesLayer("walk", "Heritage walk"),
		},
		bsView(14.5, 11, 19, [10.5255, 52.2636]),
	),
	...config.features({walk: plain(walk)}),
	...config.featureList("walk", true),
};

const options: CreateOptions = {
	uiState: {
		list: {
			detailsInList: true,
			showSelectedOnly: true,
			deselectOnClick: true,
		},
	},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
