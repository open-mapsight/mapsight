import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const style = {"stroke-width": 2, "stroke-opacity": 1, "fill-opacity": 1};
const proposal = fc([
	poly(
		"meadow",
		[
			[
				[10.514, 52.261],
				[10.518, 52.271],
				[10.533, 52.275],
				[10.536, 52.271],
				[10.523, 52.268],
				[10.52, 52.261],
				[10.514, 52.261],
			],
		],
		{...style, name: "Meadow", fill: "#16a34a", stroke: "#14532d"},
	),
	poly(
		"water",
		[
			[
				[10.517, 52.261],
				[10.519, 52.27],
				[10.535, 52.274],
				[10.536, 52.273],
				[10.521, 52.269],
				[10.518, 52.261],
				[10.517, 52.261],
			],
		],
		{...style, name: "Canal", fill: "#0ea5e9", stroke: "#075985"},
	),
]);
const plan = features("plan", true, false, {}, "simplestyle");
const opacity = 0.7;
if (plan.options) plan.options.opacity = opacity;
const layers = {osm: baseOsmLayer(), plan};
const baseMapsightConfig = {
	...config.map(layers, bsView(14)),
	...config.features({plan: plain(proposal)}),
};

function Transparency() {
	const {setLayerOption} = useMapActions<keyof typeof layers>();
	return (
		<label className="pointer-events-auto m-3 grid gap-2 rounded bg-white px-3 py-2 text-sm shadow">
			Canal plan opacity
			<input
				type="range"
				min={0}
				max={1}
				step={0.05}
				defaultValue={opacity}
				onChange={(event) =>
					setLayerOption(
						"plan",
						"opacity",
						event.target.valueAsNumber,
					)
				}
			/>
		</label>
	);
}

export default function CanalPlan() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			components={{MapOverlayTopLeft: Transparency}}
		/>
	);
}
