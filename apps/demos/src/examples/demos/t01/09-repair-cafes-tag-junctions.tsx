import * as config from "@mapsight/ui/config";
import {
	TAG_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const workshops = [
	[
		10.5265,
		52.2731,
		"Campus makerspace",
		["Soldering", "3D printing"],
		["Wed", "Sat"],
	],
	[
		10.5092,
		52.2634,
		"Westside menders",
		["Sewing", "Soldering"],
		["Tue", "Sat"],
	],
	[
		10.5318,
		52.2619,
		"Magni tool library",
		["Woodwork", "Sewing"],
		["Wed", "Thu"],
	],
	[
		10.5392,
		52.2672,
		"Synth bench",
		["Soldering", "3D printing"],
		["Tue", "Thu"],
	],
	[
		10.5204,
		52.2564,
		"South workshop",
		["Soldering", "Woodwork"],
		["Wed", "Sat"],
	],
	[
		10.5158,
		52.2726,
		"Upcycle loft",
		["Sewing", "3D printing"],
		["Tue", "Sat"],
	],
] as const;

const cafes = fc(
	workshops.map(([lon, lat, name, tools, days]) =>
		pt(name, lon, lat, {
			name,
			mapsightIconId: "fa-wrench/#9a3412",
			listInformation: tools.join(" · "),
			description: `Drop in on ${days.join(" or ")} for ${tools.join(" and ")}.`,
			tagGroups: {
				"Skills · match all": {andJunction: true, tags: tools},
				"Days · match any": {andJunction: false, tags: days},
			},
		}),
	),
);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			cafes: placesLayer("cafes", "Repair cafés"),
		},
		bsView(13.8, 11, 19, [10.524, 52.265]),
	),
	...config.features({
		cafes: withFilter(plain(cafes), TAG_FILTER),
	}),
	...config.featureList("cafes", true),
};

const options: CreateOptions = {
	uiState: {
		tagSwitcher: {show: true, featureSourceId: "cafes"},
		list: {selectOnClick: "mainAndIcon"},
	},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
