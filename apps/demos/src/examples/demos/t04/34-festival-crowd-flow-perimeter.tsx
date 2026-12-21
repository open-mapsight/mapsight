import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

// Ring order determines the direction of the arrows.
const data = fc([
	poly(
		"arena",
		[
			[
				[10.5222, 52.2704],
				[10.5256, 52.2708],
				[10.5268, 52.2696],
				[10.5258, 52.2683],
				[10.5224, 52.2686],
				[10.5222, 52.2704],
			],
		],
		{name: "Main stage", description: "Clockwise around the arena."},
	),
	poly(
		"food",
		[
			[
				[10.5276, 52.2706],
				[10.5308, 52.2706],
				[10.5318, 52.2694],
				[10.5306, 52.2684],
				[10.5278, 52.2686],
				[10.5276, 52.2706],
			],
		],
		{name: "Food court", description: "Clockwise past the stalls."},
	),
	poly(
		"garden",
		[
			[
				[10.5234, 52.2676],
				[10.524, 52.2663],
				[10.5274, 52.2665],
				[10.5268, 52.2678],
				[10.5234, 52.2676],
			],
		],
		{name: "Garden", description: "Counterclockwise around the lawn."},
	),
	poly(
		"camp",
		[
			[
				[10.5284, 52.2678],
				[10.5286, 52.2664],
				[10.5314, 52.2663],
				[10.5312, 52.2676],
				[10.5284, 52.2678],
			],
		],
		{name: "Camp", description: "Counterclockwise around the tents."},
	),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			perimeter: interactiveFeatures("perimeter", true, {}, "perimeter"),
		},
		bsView(initialZoom(16), 14, 18, [10.527, 52.2685]),
	),
	...features({perimeter: plain(data)}),
};

export default function FestivalPerimeters() {
	return <VectorMap config={config} />;
}
