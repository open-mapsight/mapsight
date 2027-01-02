import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";

function studio(
	id: string,
	name: string,
	specialty: string,
	lon: number,
	lat: number,
) {
	return {id, name, specialty, lon, lat};
}

export const studios = [
	studio("01", "Oker Bikes", "Cargo bikes", 10.523, 52.264),
	studio("02", "Studio Echo", "Acoustic furniture", 10.539, 52.273),
	studio("03", "Nordlicht", "Modular lighting", 10.508, 52.276),
	studio("04", "Werkraum", "Solar kitchens", 10.542, 52.26),
];
const pins = fc(
	studios.map(({id, name, lon, lat}) =>
		pt(id, lon, lat, {name, mapsightIconId: `${id}/#4338ca`}),
	),
);
export const config = {
	...map(
		{
			osm: baseOsmLayer(),
			studios: interactiveFeatures("studios", true, {}, "features", {
				fitFeaturesInViewSelections: [],
				keepFeaturesInViewSelections: [],
			}),
		},
		bsView(13),
	),
	...features({studios: plain(pins)}),
};
