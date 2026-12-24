import {useDispatch} from "react-redux";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {filterListQuery} from "@mapsight/ui/store/actions";
import type {CreateOptions, MapsightUiStore} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const hubs = fc([
	pt("station-north", 10.5432, 52.2558, {
		name: "Central Station North",
		mapsightIconId: "fa-bicycle/#1d4ed8",
		listInformation: "Cargo bike · rain canopy · child seats",
		description: "Use the blue lockers by the north entrance.",
	}),
	pt("station-south", 10.5348, 52.2498, {
		name: "Central Station South",
		mapsightIconId: "fa-bicycle/#1d4ed8",
		listInformation: "Cargo trike · flatbed · 120 kg",
		description: "Pick up the trike near the parcel lockers.",
	}),
	pt("burgplatz", 10.5241, 52.2644, {
		name: "Burgplatz",
		mapsightIconId: "fa-bicycle/#1d4ed8",
		listInformation: "Cargo bike · child seats · electric assist",
		description: "Find the family bikes beside the museum.",
	}),
	pt("north", 10.5266, 52.2816, {
		name: "North Terminal",
		mapsightIconId: "fa-bicycle/#1d4ed8",
		listInformation: "Cargo trike · rain canopy · 100 kg",
		description: "The dock is next to the tram terminus.",
	}),
	pt("west", 10.4992, 52.2588, {
		name: "Weststadt",
		mapsightIconId: "fa-bicycle/#1d4ed8",
		listInformation: "Cargo trike · flatbed · 150 kg",
		description: "Look for the loading ramp near the hardware shop.",
	}),
]);

function QuickSearch() {
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	return (
		<div className="flex flex-wrap items-center gap-2 bg-blue-50 p-3 text-blue-950">
			<strong>Try a search</strong>
			{["station rain", "child seats", "flatbed", ""].map((query) => (
				<button
					key={query}
					type="button"
					className="rounded-full border border-blue-200 bg-white px-3 py-1.5 font-medium hover:bg-blue-100"
					onClick={() => dispatch(filterListQuery(query))}
				>
					{query || "Show all"}
				</button>
			))}
		</div>
	);
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			hubs: placesLayer("hubs", "Cargo bike docks"),
		},
		bsView(12.85, 11, 19, [10.521, 52.266]),
	),
	...config.features({hubs: plain(hubs)}),
	...config.featureList("hubs", true),
};

const options: CreateOptions = {
	uiState: {list: {filterControl: true, selectOnClick: "mainAndIcon"}},
};

export default function Demo() {
	return (
		<PlacesMap config={baseConfig} options={options}>
			<QuickSearch />
		</PlacesMap>
	);
}
