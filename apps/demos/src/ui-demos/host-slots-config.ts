import {fromLonLat} from "ol/proj";

import * as config from "@mapsight/ui/config";
import {
	TAG_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import {
	interactiveFeatures,
	metaData,
	osm,
} from "@mapsight/ui/config/map/layers";

import {osmTileUrl} from "../osm-tile-url.ts";

export {default as styleFunction} from "../generated/mapsight-vector-styles/demo";

const hut = (
	name: string,
	lon: number,
	lat: number,
	altitude: number,
	season: "All year" | "Summer",
) => ({
	type: "Feature" as const,
	id: name,
	geometry: {type: "Point" as const, coordinates: [lon, lat]},
	properties: {
		name,
		listInformation: `${altitude} m`,
		description: `<p>Made-up hut for this demo. Open: ${season.toLowerCase()}.</p>`,
		tagGroups: {Season: {andJunction: false, tags: [season]}},
	},
});

export const huts = {
	type: "FeatureCollection" as const,
	features: [
		hut("Larch Hut", 11.352, 47.318, 1640, "All year"),
		hut("Marmot Hut", 11.387, 47.334, 1910, "Summer"),
		hut("Scree Hut", 11.421, 47.322, 2230, "Summer"),
		hut("Spring Hut", 11.402, 47.306, 1480, "All year"),
	],
};

const [west, south] = fromLonLat([11.1, 47.1]) as [number, number];
const [east, north] = fromLonLat([11.7, 47.5]) as [number, number];
const [x, y] = fromLonLat([11.39, 47.321]) as [number, number];

export const baseMapsightConfig = {
	...config.map(
		{
			osm: osm(
				osmTileUrl,
				true,
				metaData(
					"OSM",
					'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
					true,
					false,
					true,
					"Base map",
				),
			),
			huts: interactiveFeatures(
				"huts",
				true,
				metaData("Huts", null, true, false, false, "Places"),
				{style: "features", mapsightIconId: "marker"},
			),
		},
		config.mapView(
			config.mapViewCenter(x, y),
			config.mapViewExtent(west, south, east, north),
			13,
			10,
			18,
		),
	),
	...config.features({huts: withFilter(plain(huts), TAG_FILTER)}),
	...config.featureList("huts", true),
};
