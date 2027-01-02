import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

function quad(
	name: string,
	x: number,
	y: number,
	floors: number,
	roofColor: string,
) {
	// The second ring cuts a courtyard out of the first.
	const ring = (r: number): [number, number][] => [
		[x - r, y - r * 0.68],
		[x + r * 1.4, y - r * 0.36],
		[x + r, y + r * 0.68],
		[x - r * 1.4, y + r * 0.36],
		[x - r, y - r * 0.68],
	];
	return poly(name, [ring(0.001), ring(0.00055).reverse()], {
		name,
		floors,
		roofColor,
		description: `${floors} floors around an open courtyard.`,
	});
}

const data = fc([
	quad("Library", 10.5249, 52.2699, 4, "#818cf8"),
	quad("Studio", 10.5286, 52.2703, 6, "#fb7185"),
	quad("Botany", 10.5252, 52.2678, 3, "#2dd4bf"),
	quad("Physics", 10.5289, 52.2682, 5, "#fbbf24"),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			campus: interactiveFeatures("campus", true, {}, "campus"),
		},
		bsView(initialZoom(16), 14, 18, [10.5268, 52.2692]),
	),
	...features({campus: plain(data)}),
};

export default function CourtyardCampus() {
	return <VectorMap config={config} />;
}
