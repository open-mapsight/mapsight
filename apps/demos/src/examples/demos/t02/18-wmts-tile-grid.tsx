import {map} from "@mapsight/ui/config";
import {wmtsCapabilitiesToLayers} from "@mapsight/ui/config/ogc/wmts";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";

import TileDebugSource from "@mapsight/core/ol-proxy/definitions/source/TileDebugSource";
import WMTSSource from "@mapsight/core/ol-proxy/definitions/source/WMTSSource";

import {osmTileUrl} from "../../../osm-tile-url.ts";
import {baseOsmLayer, bsView} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

// Sample WMTS capabilities. Its REST template addresses the configured OSM tiles.
const template = decodeURI(new URL(osmTileUrl, location.href).href)
	.replace("{z}", "{TileMatrix}")
	.replace("{x}", "{TileCol}")
	.replace("{y}", "{TileRow}");
const matrices = Array.from(
	{length: 20},
	(_, z) => `
	<TileMatrix><ows:Identifier>${z}</ows:Identifier>
	<ScaleDenominator>${559082264.0287178 / 2 ** z}</ScaleDenominator>
	<TopLeftCorner>-20037508.342789244 20037508.342789244</TopLeftCorner>
	<TileWidth>256</TileWidth><TileHeight>256</TileHeight>
	<MatrixWidth>${2 ** z}</MatrixWidth><MatrixHeight>${2 ** z}</MatrixHeight></TileMatrix>`,
).join("");
const capabilities = `<Capabilities version="1.0.0" xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1">
	<Contents><Layer>
		<ows:Identifier>streets</ows:Identifier>
		<Style isDefault="true"><ows:Identifier>default</ows:Identifier></Style>
		<Format>image/png</Format>
		<TileMatrixSetLink><TileMatrixSet>web</TileMatrixSet></TileMatrixSetLink>
		<ResourceURL format="image/png" resourceType="tile" template="${template.replaceAll("&", "&amp;")}"/>
	</Layer>
	<TileMatrixSet><ows:Identifier>web</ows:Identifier>
		<ows:SupportedCRS>urn:ogc:def:crs:EPSG::3857</ows:SupportedCRS>${matrices}
	</TileMatrixSet></Contents></Capabilities>`;

const [streets] = wmtsCapabilitiesToLayers(capabilities, {
	projection: "EPSG:3857",
});
if (!streets) throw new Error("Missing Web Mercator tile matrix");
const baseMapsightConfig = map(
	{
		streets: {...streets.definition, metaData: baseOsmLayer().metaData},
		grid: {
			type: "TileLayer",
			options: {
				visible: true,
				source: {type: "TileDebugSource", options: {}},
			},
		},
	},
	bsView(),
);

function GridToggle() {
	const [visible, setVisible] = useLayerVisibility("grid");
	return (
		<label className="pointer-events-auto m-3 rounded bg-white px-3 py-2 text-sm shadow">
			<input
				type="checkbox"
				checked={visible}
				onChange={(event) => setVisible(event.target.checked)}
			/>{" "}
			Tile matrix, column and row
		</label>
	);
}

export default function TileGrid() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			dependencies={[WMTSSource, TileDebugSource]}
			components={{MapOverlayTopLeft: GridToggle}}
		/>
	);
}
