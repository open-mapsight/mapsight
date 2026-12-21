import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const sharedTrack: [number, number][] = [
	[10.5235, 52.268],
	[10.527, 52.268],
	[10.5301, 52.2698],
];

function tram(
	name: string,
	color: string,
	route: string,
	from: number,
	to: number,
) {
	return line(name, [[10.519, from], ...sharedTrack, [10.5346, to]], {
		name,
		color,
		description: route + " via Market Square.",
	});
}

const routes = fc([
	tram("T1", "#0369a1", "University to North Park", 52.273, 52.273),
	tram("T2", "#be123c", "West Gate to the city museum", 52.268, 52.2698),
	tram("T3", "#047857", "Riverside to Central Station", 52.264, 52.264),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			trams: interactiveFeatures("trams", true, {}, "trams"),
		},
		bsView(initialZoom(15)),
	),
	...features({trams: plain(routes)}),
};

export default function TramLines() {
	return <VectorMap config={config} />;
}
