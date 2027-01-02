import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const pharmacies = fc([
	pt("market", 10.5215, 52.2626, {
		name: "Lion Pharmacy",
		mapsightIconId: "fa-hospital/#047857",
		description: "Old Town · Night window in the market arcade.",
	}),
	pt("north", 10.5254, 52.2836, {
		name: "Maple Pharmacy",
		mapsightIconId: "fa-hospital/#047857",
		description: "North Terminal · Counter beside the tram platforms.",
	}),
	pt("station", 10.5382, 52.2533, {
		name: "Platform Pharmacy",
		mapsightIconId: "fa-hospital/#047857",
		description: "Central Station · Window facing the forecourt.",
	}),
	pt("west", 10.4948, 52.2482, {
		name: "Meadow Pharmacy",
		mapsightIconId: "fa-hospital/#047857",
		description: "Weststadt · Counter in the shopping centre.",
	}),
]);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			pharmacies: placesLayer("pharmacies", "Sample pharmacies"),
		},
		bsView(12.75, 11, 19, [10.517, 52.266]),
	),
	...config.features({pharmacies: plain(pharmacies)}),
	...config.featureList("pharmacies", true),
};

const options: CreateOptions = {
	uiState: {
		pageTitle: {show: true},
		title: "Fictional pharmacies · Sort by starting point",
		places: {
			hubs: {
				type: "group",
				title: "Transit hubs",
				entries: {
					central: {
						title: "Central Station",
						x: 10.5396,
						y: 52.2524,
					},
					north: {
						title: "North Terminal",
						x: 10.5262,
						y: 52.2848,
					},
				},
			},
			districts: {
				type: "group",
				title: "Districts",
				entries: {
					oldTown: {
						title: "Old Town",
						x: 10.5218,
						y: 52.2644,
					},
					west: {title: "Weststadt", x: 10.4935, y: 52.2472},
				},
			},
		},
		listDefaultSortingByFeatureSource: {
			pharmacies: {place: "hubs,central"},
		},
		list: {sortControl: true},
	},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
