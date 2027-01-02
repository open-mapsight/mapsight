import {map, mapView} from "@mapsight/ui/config";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";

import ImageLayer from "@mapsight/core/ol-proxy/definitions/layer/ImageLayer";
import ImageStaticSource from "@mapsight/core/ol-proxy/definitions/source/ImageStaticSource";

import {BS_CENTER_3857} from "../../shared/geo.ts";
import {makeFloorplanSvg} from "./illustrations.ts";
import {LayerMap} from "./layer-map.tsx";

const [x, y] = BS_CENTER_3857;
const imageExtent = [x - 400, y - 260, x + 400, y + 260];

function floor(title: string, names: string[], visible: boolean) {
	const url = makeFloorplanSvg(
		title,
		"#f1f5f9",
		names.map((name, i) => ({
			name,
			x: 50 + (i % 3) * 245,
			y: i < 3 ? 60 : 295,
			w: 210,
			h: 164,
			fill: i % 2 ? "#99f6e4" : "#fed7aa",
		})),
	);
	return {
		type: "ImageLayer",
		metaData: {isBaseLayer: true},
		options: {
			visible,
			source: {type: "ImageStaticSource", options: {imageExtent, url}},
		},
	};
}

const initialZoom = window.matchMedia("(max-width: 760px)").matches ? 16 : 17;
const baseMapsightConfig = map(
	{
		ground: floor(
			"Ground floor",
			["Robots", "Circuits", "3D printing", "Café", "Welcome", "Repairs"],
			true,
		),
		upper: floor(
			"First floor",
			["Textiles", "Woodwork", "Paper", "Ceramics", "Lounge", "Glass"],
			false,
		),
	},
	mapView(
		[x, y],
		[x - 1200, y - 800, x + 1200, y + 800],
		initialZoom,
		16,
		19,
	),
);

function FloorPicker() {
	const [ground, showGround] = useLayerVisibility("ground");
	const [, showUpper] = useLayerVisibility("upper");
	return (
		<label className="pointer-events-auto m-3 rounded bg-white px-3 py-2 text-sm shadow">
			Maker fair ·{" "}
			<select
				value={ground ? "ground" : "upper"}
				onChange={(event) =>
					event.target.value === "ground"
						? showGround(true)
						: showUpper(true)
				}
			>
				<option value="ground">Ground floor</option>
				<option value="upper">First floor</option>
			</select>
		</label>
	);
}

export default function MakerFair() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			dependencies={[ImageLayer, ImageStaticSource]}
			components={{MapOverlayTopLeft: FloorPicker}}
		/>
	);
}
