import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const bridge: [number, number][] = [
	[10.524, 52.268],
	[10.53, 52.27],
];
const style = {"stroke-width": 10, "stroke-opacity": 1};

const blue = features("blue", true, false, {}, "simplestyle");
const orange = features("orange", true, false, {}, "simplestyle");
if (blue.options) blue.options.zIndex = 3;
if (orange.options) orange.options.zIndex = 2;

const layers = {osm: baseOsmLayer(), blue, orange};
const baseConfig = {
	...config.map(layers, bsView(15)),
	...config.features({
		blue: plain(
			fc([
				line("river", [[10.52, 52.271], ...bridge, [10.534, 52.267]], {
					...style,
					stroke: "#0369a1",
				}),
			]),
		),
		orange: plain(
			fc([
				line("hill", [[10.52, 52.265], ...bridge, [10.534, 52.273]], {
					...style,
					stroke: "#c2410c",
				}),
			]),
		),
	}),
};

function RouteOrder() {
	const {setLayerOption} = useMapActions<keyof typeof layers>();
	return (
		<label className="pointer-events-auto m-3 grid gap-1 rounded bg-white p-3 text-sm shadow">
			Show on top
			<select
				className="rounded border border-slate-300 p-1"
				defaultValue="3"
				onChange={(event) =>
					setLayerOption("blue", "zIndex", Number(event.target.value))
				}
			>
				<option value="3">Blue · River route</option>
				<option value="1">Orange · Hill route</option>
			</select>
		</label>
	);
}

export default function BridgeRoutes() {
	return (
		<LayerMap
			config={baseConfig}
			components={{MapOverlayTopLeft: RouteOrder}}
		/>
	);
}
