import * as config from "@mapsight/ui/config";
import {xhrJsonRefreshing} from "@mapsight/ui/config/feature/sources";
import {
	interactiveFeatures,
	metaData,
	metaDataWithAttributionHtml,
	osm,
} from "@mapsight/ui/config/map/layers";
import type {CreateOptions} from "@mapsight/ui/types";

import {osmTileUrl} from "../osm-tile-url.ts";

export {default as styleFunction} from "../generated/mapsight-vector-styles/demo";

/** Answered by the page itself, see `useMockFeeds()`. */
export const feedUrl = new URL("/__demo/bike-docks.json", location.origin).href;

const docks = [
	{name: "Schloss", lon: 10.527, lat: 52.264, spaces: 12},
	{name: "Campus", lon: 10.531, lat: 52.274, spaces: 8},
	{name: "Magni", lon: 10.535, lat: 52.267, spaces: 5},
	{name: "Eiermarkt", lon: 10.519, lat: 52.268, spaces: 9},
];

/** Free spaces that change with every request. */
export function createFeed(request: number) {
	return {
		type: "FeatureCollection",
		features: docks.map(({name, lon, lat, spaces}, index) => ({
			type: "Feature",
			id: name,
			geometry: {type: "Point", coordinates: [lon, lat]},
			properties: {
				name: `${name}: ${spaces + Math.round(4 * Math.sin(request + index))} free`,
			},
		})),
	};
}

export const baseMapsightConfig = {
	...config.map(
		{
			osm: osm(
				osmTileUrl,
				true,
				metaDataWithAttributionHtml(
					metaData("OSM", null, true, false, true, "Base map"),
					'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
				),
			),
			docks: interactiveFeatures(
				"docks",
				true,
				metaData("Bike docks", null, true, false, false, "Live data"),
				{style: "features", mapsightIconId: "marker"},
			),
		},
		config.mapView(
			config.mapViewCenter(1172100, 6850300),
			config.mapViewExtent(1097392, 6789091, 1240635, 6895797),
			14,
			10,
			18,
		),
	),
	...config.features({
		docks: xhrJsonRefreshing(feedUrl, 5000, {
			pauseWhenHidden: true,
			staleAfter: 20_000,
		}),
	}),
	...config.featureList("docks", true),
};

export const createOptions: CreateOptions = {
	lang: "en",
	uiState: {
		map: {show: true},
		list: {show: true},
		layerSwitcher: {
			show: {internal: true, external: false},
			internal: {grouped: true},
		},
	},
};
