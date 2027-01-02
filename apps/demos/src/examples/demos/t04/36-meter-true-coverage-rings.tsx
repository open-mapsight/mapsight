import {fromLonLat, getPointResolution} from "ol/proj";

import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

function antenna(name: string, lon: number, lat: number, radiusMeters: number) {
	// At this latitude a metre on the ground spans about 1.63 map units.
	const metresPerUnit = getPointResolution(
		"EPSG:3857",
		1,
		fromLonLat([lon, lat]),
		"m",
	);
	return pt(name, lon, lat, {
		name,
		radiusMeters,
		mapRadius: radiusMeters / metresPerUnit,
	});
}

const data = fc([
	antenna("West", 10.513, 52.2725, 400),
	antenna("Campus", 10.528, 52.2754, 280),
	antenna("East", 10.5405, 52.271, 460),
	antenna("Park", 10.5205, 52.264, 500),
	antenna("Station", 10.535, 52.261, 330),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			coverage: vectorLayer("coverage", true, false, {}, "coverage"),
		},
		bsView(initialZoom(14), 12, 15),
	),
	...features({coverage: plain(data)}),
};

export default function CoverageRings() {
	return (
		<VectorMap config={config}>
			<p className="bg-sky-50 px-4 py-3 text-[14px] text-sky-950">
				Zoom in and out. Each antenna covers the same streets at every
				scale.
			</p>
		</VectorMap>
	);
}
