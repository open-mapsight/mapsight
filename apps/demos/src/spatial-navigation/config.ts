import * as config from "@mapsight/ui/config";
import {
	TAG_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import type {FeatureSourceData} from "@mapsight/core/lib/feature-sources/types";
import type {LayerDefinition} from "@mapsight/core/lib/map/lib/WithLayers";
import XYZSource from "@mapsight/core/ol-proxy/definitions/source/XYZSource";

import {SPATIAL_NAV_STOPS} from "./stops.ts";

export {default as styleFunction} from "../generated/mapsight-vector-styles/demo";

/** Feature source and layer id of the stops. */
export const STOPS_ID = "stops";

/**
 * Offline backdrop: one local SVG tile repeated across the map, so rotation
 * is visible without loading map tiles from a remote server.
 */
const gridTileUrl = new URL("./grid-tile.svg", import.meta.url).toString();

const gridLayer: LayerDefinition = {
	type: "TileLayer",
	metaData: metaData("Grid", "Synthetic grid", false, false, true, "Base"),
	options: {
		visible: true,
		source: {
			type: "XYZSource",
			options: {url: gridTileUrl},
		},
	},
};

export const baseMapsightConfig = {
	...config.map(
		{
			grid: gridLayer,
			[STOPS_ID]: interactiveFeatures(
				STOPS_ID,
				true,
				metaData("Stops", null, true, true, false, "Transit"),
				{
					style: "features",
					mapsightIconId: "haltestelle",
				},
			),
		},
		config.mapView(
			config.mapViewCenter(1171479, 6848253),
			config.mapViewExtent(1097392, 6789091, 1240635, 6895797),
			15,
			12,
			18,
		),
	),
	...config.features({
		[STOPS_ID]: withFilter(
			plain(SPATIAL_NAV_STOPS as unknown as FeatureSourceData),
			TAG_FILTER,
		),
	}),
	...config.featureList(STOPS_ID, true),
};

export const createOptions: CreateOptions = {
	lang: "en",
	// The default plugins plus the XYZ source used by the offline grid.
	plugins: createDefaultPlugins({
		olProxy: {dependencies: [XYZSource]},
	}),
	imagesUrl: "/img/",
	uiState: {
		map: {
			show: true,
		},
		list: {
			show: true,
			selectOnClick: "mainAndIcon",
			selectionBehavior: {
				desktop: "scrollToMap",
				mobile: "showInMapOnlyView",
			},
		},
		tagSwitcher: {
			show: true,
			featureSourceId: STOPS_ID,
			sortTags: true,
		},
		layerSwitcher: {
			show: {
				internal: false,
				external: false,
			},
		},
	},
};
