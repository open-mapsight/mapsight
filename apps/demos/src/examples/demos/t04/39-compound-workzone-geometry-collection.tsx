import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const entry = [10.519, 52.267];
const exit = [10.5346, 52.267];
const detour = [
	entry,
	[10.522, 52.2705],
	[10.527, 52.2713],
	[10.532, 52.2705],
	exit,
];
const site = [
	[10.522, 52.2685],
	[10.5316, 52.2685],
	[10.5316, 52.2655],
	[10.522, 52.2655],
	[10.522, 52.2685],
];

const data = fc([
	{
		type: "Feature",
		id: "bridge",
		properties: {
			name: "Bridge resurfacing",
			description:
				"The closure, detour and both gates belong to this incident.",
		},
		geometry: {
			type: "GeometryCollection",
			geometries: [
				{type: "Polygon", coordinates: [site]},
				{type: "LineString", coordinates: detour},
				{type: "Point", coordinates: entry},
				{type: "Point", coordinates: exit},
			],
		},
	},
]);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			workzone: interactiveFeatures("workzone", true, {}, "workzone"),
		},
		bsView(initialZoom(15), 13, 18, [10.5268, 52.268]),
	),
	...features({workzone: plain(data)}),
};

export default function CompoundWorkzone() {
	return (
		<VectorMap config={config}>
			<p className="bg-orange-50 px-4 py-3 text-[14px] text-orange-950">
				Select a gate, the blue detour or the orange work zone to open
				the same incident.
			</p>
		</VectorMap>
	);
}
