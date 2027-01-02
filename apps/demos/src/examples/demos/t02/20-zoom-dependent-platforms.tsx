import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import useMapView from "@mapsight/ui/hooks/useMapView";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const stations = fc([
	pt("central", 10.5268, 52.2689, {mapsightIconId: "C/#155e75"}),
	pt("west", 10.5218, 52.2689, {mapsightIconId: "W/#155e75"}),
]);
const platforms = fc([
	pt("north", 10.5268, 52.2697, {mapsightIconId: "1/#c2410c"}),
	pt("south", 10.5268, 52.2681, {mapsightIconId: "2/#c2410c"}),
	pt("west-a", 10.5208, 52.2689, {mapsightIconId: "A/#c2410c"}),
	pt("west-b", 10.5228, 52.2689, {mapsightIconId: "B/#c2410c"}),
]);

const threshold = 4; // EPSG:3857 map units per screen pixel
const overview = features("stations", true);
const detail = features("platforms", true);
if (overview.options) overview.options.minResolution = threshold;
if (detail.options) detail.options.maxResolution = threshold;
const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			stations: overview,
			platforms: detail,
		},
		bsView(15),
	),
	...config.features({
		stations: plain(stations),
		platforms: plain(platforms),
	}),
};

function LayerHint() {
	const {resolution = threshold} = useMapView() ?? {};
	return (
		<p className="m-3 rounded bg-white px-3 py-2 text-sm shadow">
			{resolution < threshold
				? "Platforms · zoom out for stations"
				: "Stations · zoom in for platforms"}
		</p>
	);
}

export default function TransitZoom() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			components={{MapOverlayTopLeft: LayerHint}}
		/>
	);
}
