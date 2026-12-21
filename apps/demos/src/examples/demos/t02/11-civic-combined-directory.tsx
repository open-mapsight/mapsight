import * as config from "@mapsight/ui/config";
import {
	combinedFeatureSource,
	plain,
} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import combinedVisibleLayers from "@mapsight/ui/plugins/common/combined-visible-layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const libraries = fc([
	pt("central", 10.5284, 52.2642, {
		name: "Central library",
		listInformation: "Study rooms and Wi-Fi",
	}),
	pt("west", 10.5135, 52.2678, {
		name: "West library",
		listInformation: "Reading garden",
	}),
]);
const parks = fc([
	pt("south", 10.5235, 52.2558, {
		name: "Bürgerpark",
		listInformation: "Riverside trails",
	}),
	pt("east", 10.5342, 52.2651, {
		name: "Museumpark",
		listInformation: "Sculpture lawn",
	}),
]);

const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			libraries: interactiveFeatures(
				"libraries",
				true,
				metaData("Libraries", null, true, true),
				{style: "features", mapsightIconId: "L/#4338ca"},
			),
			parks: interactiveFeatures(
				"parks",
				true,
				metaData("Parks", null, true, true),
				{style: "features", mapsightIconId: "P/#047857"},
			),
		},
		bsView(14, 10, 19, [10.523, 52.262]),
	),
	...config.features({
		libraries: plain(libraries),
		parks: plain(parks),
		directory: combinedFeatureSource(),
	}),
	...config.featureList("directory", true),
};

export default function CivicDirectory() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			createPlugins={() => [
				[
					"combinedVisibleLayers",
					combinedVisibleLayers({
						combinedFeatureSourceId: "directory",
						members: ["libraries", "parks"],
					}),
				],
			]}
			uiState={{
				list: {show: true, selectOnClick: "mainAndIcon"},
				layerSwitcher: {
					show: {internal: true, external: true},
					external: {grouped: false},
				},
			}}
		/>
	);
}
