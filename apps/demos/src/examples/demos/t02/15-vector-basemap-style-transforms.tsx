import {getCenter} from "ol/extent";
import {transformExtent} from "ol/proj";

import {map, mapView} from "@mapsight/ui/config";
import {metaData} from "@mapsight/ui/config/map/layers";

import MapboxVectorLayer from "@mapsight/core/ol-proxy/definitions/layer/MapboxVectorLayer";
import {applyMapboxStyleTransforms} from "@mapsight/core/ol-proxy/definitions/layer/mapboxStyleTransforms";

import {jsonDataUrl} from "../../shared/geo.ts";
import day from "./canal-tram.json";
import {LayerMap, splitBaseLayers} from "./layer-map.tsx";

// The same bundled vector tile supplies both styles.
function paint(id: string, property: string, color: string) {
	return {
		op: "setLayerProperties" as const,
		selector: {ids: [id]},
		properties: {paint: {[property]: color}},
	};
}
const night = applyMapboxStyleTransforms(day, [
	paint("land", "background-color", "#0f172a"),
	paint("streets", "line-color", "#243451"),
	paint("canals", "line-color", "#396590"),
	paint("parks", "fill-color", "#196358"),
	paint("tram", "line-color", "#60e8fa"),
]);

function basemap(title: string, style: object, visible: boolean) {
	return {
		type: "MapboxVectorLayer",
		options: {
			visible,
			sourceId: "canal-tram",
			styleUrl: jsonDataUrl(style),
		},
		metaData: metaData(title, null, true, true, true),
	};
}
const extent = transformExtent(
	day.sources["canal-tram"].bounds,
	"EPSG:4326",
	"EPSG:3857",
);
const baseMapsightConfig = map(
	{
		day: basemap("Day", day, true),
		night: basemap("Night", night, false),
	},
	mapView(getCenter(extent), extent, 15, 14, 17),
);

export default function TransitBasemap() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			dependencies={[MapboxVectorLayer]}
			uiState={{layerSwitcher: splitBaseLayers}}
		/>
	);
}
