import {fromLonLat, transformExtent} from "ol/proj";

import {features, map, mapView} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, fc, line} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

// Illustrative routes and contours in the Alps, north of Innsbruck.
const data = fc([
	line(
		"ridge",
		[
			[11.37, 47.333],
			[11.379, 47.331],
			[11.386, 47.328],
			[11.391, 47.3275],
			[11.4, 47.329],
			[11.411, 47.332],
		],
		{kind: "trail", name: "Northern Ridge Trail"},
	),
	line(
		"brook",
		[
			[11.369, 47.326],
			[11.379, 47.323],
			[11.388, 47.324],
			[11.396, 47.323],
			[11.405, 47.3205],
			[11.412, 47.32],
		],
		{kind: "river", name: "Silver Brook"},
	),
	line(
		"meadow",
		[
			[11.37, 47.316],
			[11.378, 47.318],
			[11.386, 47.3195],
			[11.394, 47.319],
			[11.401, 47.317],
			[11.41, 47.316],
		],
		{kind: "trail", name: "Wildflower Meadow Trail"},
	),
	line(
		"saddle",
		[
			[11.369, 47.335],
			[11.381, 47.3335],
			[11.39, 47.331],
			[11.4, 47.333],
			[11.41, 47.335],
		],
		{kind: "contour", elevationM: 1850},
	),
	line(
		"valley",
		[
			[11.371, 47.321],
			[11.38, 47.321],
			[11.391, 47.3214],
			[11.404, 47.319],
			[11.41, 47.3188],
		],
		{kind: "contour", elevationM: 1650},
	),
]);

const trails = vectorLayer("trails", true, false, {}, "trails");

const config = {
	...map(
		{osm: baseOsmLayer(), trails},
		mapView(
			fromLonLat([11.39, 47.325]),
			transformExtent(
				[11.25, 47.25, 11.55, 47.4],
				"EPSG:4326",
				"EPSG:3857",
			),
			initialZoom(14),
			11,
			17,
		),
	),
	...features({trails: plain(data)}),
};

export default function AlpineTrailLabels() {
	return <VectorMap config={config} />;
}
