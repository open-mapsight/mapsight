import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {
	features,
	interactiveFeatures,
	metaData,
} from "@mapsight/ui/config/map/layers";

import ImageLayer from "@mapsight/core/ol-proxy/definitions/layer/ImageLayer";
import ImageStaticSource from "@mapsight/core/ol-proxy/definitions/source/ImageStaticSource";

import {
	BS_CENTER_3857,
	baseOsmLayer,
	bbox4326To3857,
	fc,
	line,
	pt,
} from "../../shared/geo.ts";
import {makeTileThumb, svgDataUrl} from "./illustrations.ts";
import {LayerMap, splitBaseLayers} from "./layer-map.tsx";

const street = baseOsmLayer("Streets", false);
const imageExtent = bbox4326To3857([10.4668, 52.2443, 10.5868, 52.2935]);
const site =
	svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="940">
	<rect width="1400" height="940" fill="#172554"/>
	<path d="M0 384H1400M0 556H1400M595 0V940M805 0V940M700 0V940" stroke="#30477c" stroke-width="32"/>
	<g fill="#48669f"><rect x="622" y="410" width="51" height="120" rx="8"/><rect x="727" y="410" width="51" height="120" rx="8"/></g>
	<g fill="#22d3ee" fill-opacity=".26"><circle cx="595" cy="384" r="38"/><circle cx="805" cy="556" r="38"/></g>
	<g text-anchor="middle" fill="#dbeafe" font-family="sans-serif" font-size="16"><text x="595" y="337">West stage</text><text x="753" y="607">East stage</text></g>
</svg>`);
const trail = line(
	"trail",
	[
		[10.5178, 52.2734],
		[10.5268, 52.2689],
		[10.5358, 52.2644],
	],
	{name: "Lantern walk", kind: "trail"},
);
const stations = fc([
	pt("stage", 10.5178, 52.2734, {
		name: "West stage",
		mapsightIconId: "W/#fbbf24",
	}),
	pt("east", 10.5358, 52.2644, {
		name: "East stage",
		mapsightIconId: "E/#fbbf24",
	}),
]);

const baseMapsightConfig = {
	...config.map(
		{
			street: {
				...street,
				metaData: {
					...street.metaData,
					visibleInExternalLayerSwitcher: true,
					layerSwitcherPreviewUrl: makeTileThumb(
						"#e2e8f0",
						"#fff",
						"#f59e0b",
						"STREETS",
					),
				},
			},
			site: {
				type: "ImageLayer",
				metaData: {
					...metaData("Festival plan", null, true, true, true),
					layerSwitcherPreviewUrl: site,
				},
				options: {
					visible: true,
					source: {
						type: "ImageStaticSource",
						options: {
							url: site,
							imageExtent,
						},
					},
				},
			},
			walk: features(
				"walk",
				true,
				false,
				metaData("Lantern walk", null, true, true, false, "Festival"),
				"trails",
			),
			// Only the site plan needs stage pins, and only while the walk is shown.
			stages: interactiveFeatures("stages", true, {
				group: "Festival",
				visibleWhenLayerIds: ["site", "walk"],
			}),
		},
		config.mapView(BS_CENTER_3857, imageExtent, 14, 13, 17),
	),
	...config.features({
		walk: plain(fc([trail])),
		stages: plain(stations),
	}),
};

export default function FestivalPlan() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			dependencies={[ImageLayer, ImageStaticSource]}
			uiState={{layerSwitcher: splitBaseLayers}}
		>
			<style>
				{
					".ms3-layer-switcher__entry--with-preview .ms3-layer-switcher__entry__preview { display: inline-block; width: 40px; margin-right: 6px; vertical-align: middle; }"
				}
			</style>
		</LayerMap>
	);
}
