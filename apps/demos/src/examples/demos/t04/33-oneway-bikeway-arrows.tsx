import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const data = fc([
	line(
		"west",
		[
			[10.511, 52.261],
			[10.5135, 52.2645],
			[10.5142, 52.2682],
			[10.5162, 52.2718],
			[10.5195, 52.2748],
			[10.524, 52.2768],
		],
		{
			name: "Western ring",
			description: "Ride north from the park to campus.",
		},
	),
	line(
		"canal",
		[
			[10.515, 52.2686],
			[10.5195, 52.2682],
			[10.5245, 52.2692],
			[10.5295, 52.2695],
			[10.535, 52.2686],
			[10.541, 52.2692],
		],
		{name: "Canal express", description: "Cross the centre heading east."},
	),
	line(
		"east",
		[
			[10.526, 52.2762],
			[10.5315, 52.2758],
			[10.5365, 52.2742],
			[10.5405, 52.2718],
			[10.5422, 52.2682],
		],
		{name: "Campus bypass", description: "Follow the eastern arc south."},
	),
	line(
		"south",
		[
			[10.539, 52.2655],
			[10.5345, 52.2636],
			[10.5295, 52.2622],
			[10.5242, 52.2618],
			[10.5185, 52.2624],
		],
		{name: "Station link", description: "Return west towards the park."},
	),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			bikeway: interactiveFeatures("bikeway", true, {}, "bikeway"),
		},
		bsView(initialZoom(14), 12, 18),
	),
	...features({bikeway: plain(data)}),
};

export default function BikewayArrows() {
	return <VectorMap config={config} />;
}
