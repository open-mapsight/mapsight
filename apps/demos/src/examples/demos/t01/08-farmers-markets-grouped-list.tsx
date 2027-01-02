import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const mornings = "1 · Weekday mornings";
const weekends = "2 · Weekend harvest";
const evenings = "3 · Street food after dark";

// The group number sets section order even when stalls arrive interleaved.
const stalls = [
	[
		10.5304,
		52.2621,
		"Magni night bites",
		evenings,
		"Thu · Flatbread and cider",
		"fa-utensils/#be123c",
	],
	[
		10.5182,
		52.2633,
		"Altstadtmarkt",
		weekends,
		"Sat · Berries and goat cheese",
		"fa-seedling/#15803d",
	],
	[
		10.5248,
		52.2692,
		"Hagenmarkt",
		mornings,
		"Wed · Orchard fruit and flowers",
		"fa-cafe/#a16207",
	],
	[
		10.5135,
		52.2682,
		"Oker street kitchen",
		evenings,
		"Fri · Ramen by the water",
		"fa-utensils/#be123c",
	],
	[
		10.5374,
		52.2678,
		"East ring farm cart",
		mornings,
		"Tue · Eggs and warm pretzels",
		"fa-cafe/#a16207",
	],
	[
		10.522,
		52.2573,
		"Südstraße yard",
		weekends,
		"Sun · Honey and fresh bread",
		"fa-seedling/#15803d",
	],
] as const;

const markets = fc(
	stalls.map(([lon, lat, name, group, description, mapsightIconId]) =>
		pt(name, lon, lat, {name, group, description, mapsightIconId}),
	),
);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			markets: placesLayer("markets", "Markets"),
		},
		bsView(14, 11, 19, [10.525, 52.265]),
	),
	...config.features({markets: plain(markets)}),
	...config.featureList("markets", true),
};

const options: CreateOptions = {
	future: {v8_automaticHeadings: true},
	uiState: {list: {renderGroupAs: "auto"}},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
