import {
	type PictogramGlyph,
	registerPictograms,
} from "@mapsight/traffic-style/pictograms";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const solar: PictogramGlyph = {
	source: "traffic-style",
	viewBox: "0 0 24 24",
	markup: '<circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3" stroke="currentColor" stroke-width="2"/>',
};

const battery: PictogramGlyph = {
	source: "traffic-style",
	viewBox: "0 0 24 24",
	markup: '<rect x="5" y="5" width="14" height="17" rx="2" stroke="currentColor" stroke-width="2"/><path d="M9 1h6v3H9zm5 6-6 8h4l-2 5 6-8h-4z" fill="currentColor"/>',
};

registerPictograms([
	{id: "demo-sun", ...solar},
	{id: "demo-battery", ...battery},
	{
		id: "demo-hybrid",
		source: "traffic-style",
		composition: {layout: "horizontal", glyphs: [solar, battery]},
	},
]);

function asset(
	name: string,
	icon: string,
	lon: number,
	lat: number,
	capacity: string,
) {
	return pt(name, lon, lat, {
		name,
		mapsightIconId: icon,
		markerCaption: capacity,
		description: capacity,
	});
}

const assets = fc([
	asset("Solar", "demo-sun/#facc15", 10.522, 52.2712, "180 kW"),
	asset("Storage", "demo-battery/#0369a1", 10.5316, 52.2712, "2.4 MWh"),
	asset(
		"Solar + storage",
		"demo-hybrid/#0f766e",
		10.5268,
		52.2665,
		"95 kW · 1.8 MWh",
	),
]);

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), grid: interactiveFeatures("grid", true)},
		bsView(15),
	),
	...config.features({grid: plain(assets)}),
};

export default function SolarStorage() {
	return <IconMap config={baseConfig} />;
}
