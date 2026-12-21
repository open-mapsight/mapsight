import {useDispatch} from "react-redux";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {userGeolocation} from "@mapsight/ui/config/map/layers";
import type {CreateOptions} from "@mapsight/ui/types";

import {
	REQUEST_GEOLOCATION,
	getGeolocationSuccess,
} from "@mapsight/core/lib/user-geolocation/actions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const trails = fc([
	pt("woodland", 10.5535, 52.264, {
		name: "Prinzenpark woodland loop",
		mapsightIconId: "fa-tree/#166534",
		description: "Follow the oak avenue to a shaded woodland path.",
	}),
	pt("river", 10.528, 52.2528, {
		name: "Bürgerpark river path",
		mapsightIconId: "fa-person-walking/#0f766e",
		description: "A gravel loop along the banks of the Oker.",
	}),
	pt("reeds", 10.5138, 52.2485, {
		name: "Kennelteich bird hide",
		mapsightIconId: "fa-crow/#7c3aed",
		description: "A short boardwalk through the reeds leads to the hide.",
	}),
	pt("lake", 10.4945, 52.2835, {
		name: "Ölper See lakeside loop",
		mapsightIconId: "fa-water/#0369a1",
		description: "Start at the west cove for views across the water.",
	}),
]);

function SamplePosition() {
	const dispatch = useDispatch();
	function locate(latitude: number, longitude: number) {
		dispatch({type: REQUEST_GEOLOCATION});
		dispatch(getGeolocationSuccess(latitude, longitude, 80));
	}

	return (
		<div className="flex flex-wrap items-center gap-2 bg-sky-50 p-3 text-sky-950">
			<strong>Simulate GPS near</strong>
			<button
				type="button"
				className="rounded-md bg-sky-800 px-3 py-1.5 text-white hover:bg-sky-900"
				onClick={() => locate(52.2555, 10.525)}
			>
				Bürgerpark
			</button>
			<button
				type="button"
				className="rounded-md bg-sky-800 px-3 py-1.5 text-white hover:bg-sky-900"
				onClick={() => locate(52.281, 10.498)}
			>
				Ölper See
			</button>
		</div>
	);
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			trails: placesLayer("trails", "Trailheads"),
			userGeolocation: userGeolocation("userGeolocation", true),
		},
		bsView(12.6, 11, 19, [10.524, 52.266]),
	),
	...config.features({
		trails: plain(trails),
		userGeolocation: plain(fc([])),
	}),
	...config.featureList("trails", true),
};

const options: CreateOptions = {
	uiState: {
		listSorting: "geolocation",
		list: {distanceLabel: true},
	},
};

export default function Demo() {
	return (
		<PlacesMap config={baseConfig} options={options}>
			<SamplePosition />
		</PlacesMap>
	);
}
