import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

function zone(
	name: string,
	x: number,
	y: number,
	color: string,
	opacity: number,
) {
	return poly(
		name,
		[
			[
				[x, y],
				[x + 0.012, y + 0.0005],
				[x + 0.011, y + 0.0065],
				[x - 0.001, y + 0.0055],
				[x, y],
			],
		],
		{
			name,
			zoneLabel: name,
			stroke: color,
			"stroke-width": 2,
			"stroke-opacity": 0.75,
			fill: color,
			"fill-opacity": opacity,
			description: `The original fill is ${Math.round(opacity * 100)}% opaque.`,
		},
	);
}

const data = fc([
	zone("Studios", 10.513, 52.2695, "#0369a1", 0.15),
	zone("Heritage", 10.529, 52.27, "#4f46e5", 0.01),
	zone("Solar", 10.513, 52.2615, "#b45309", 0.3),
	zone("Parkland", 10.529, 52.262, "#047857", 0.45),
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			simplestyle: interactiveFeatures(
				"simplestyle",
				true,
				{},
				"simplestyle",
			),
		},
		bsView(initialZoom(14), 12, 17),
	),
	...features({simplestyle: plain(data)}),
};

export default function ZoningEmphasis() {
	return (
		<VectorMap config={config}>
			<p className="bg-indigo-50 px-4 py-3 text-[14px] text-indigo-950">
				Hover or select <strong>Heritage</strong> to reveal its faint
				indigo fill.
			</p>
		</VectorMap>
	);
}
