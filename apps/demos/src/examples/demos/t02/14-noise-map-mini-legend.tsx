import MiniLegend from "@mapsight/ui/components/map-overlay/mini-legend";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {
	features,
	metaDataWithLegend,
	metaDataWithMiniLegend,
} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const colors = {quiet: "#0f766e", busy: "#a16207", loud: "#be123c"};
const band = (name: keyof typeof colors) => ({
	name,
	stroke: colors[name],
	"stroke-width": 7,
	"stroke-opacity": 1,
	fill: colors[name],
	"fill-opacity": 0,
});
const segments = fc([
	line(
		"river",
		[
			[10.514, 52.275],
			[10.518, 52.27],
			[10.52, 52.263],
		],
		band("quiet"),
	),
	line(
		"ring",
		[
			[10.518, 52.27],
			[10.53, 52.271],
			[10.539, 52.267],
		],
		band("busy"),
	),
	line(
		"rail",
		[
			[10.52, 52.263],
			[10.53, 52.271],
			[10.532, 52.277],
		],
		band("loud"),
	),
]);

const key = Object.entries(colors)
	.map(([label, color]) => `<span style="color:${color}">━ ${label}</span>`)
	.join(" ");
const legend = metaDataWithLegend(
	metaDataWithMiniLegend({title: "Street noise"}, key),
	`<p>${key}</p><p>Listening walk, 08:00 to 09:00. Sample ratings by volunteers.</p>`,
);
const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			noise: features("noise", true, false, legend, "simplestyle"),
		},
		bsView(14),
	),
	...config.features({noise: plain(segments)}),
};

export default function NoiseMap() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			components={{MapOverlayBottomLeft: MiniLegend}}
			uiState={{miniLegendLayer: "noise"}}
		/>
	);
}
