import {useState} from "react";

import {Circle as CircleStyle, Fill, Stroke, Style, Text} from "ol/style";

import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapController from "@mapsight/ui/hooks/useMapController";
import createLangPlugin from "@mapsight/ui/plugins/common/lang";
import createOlProxyPlugin from "@mapsight/ui/plugins/common/ol-proxy";
import type {CreateOptions} from "@mapsight/ui/types";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {bsView, fc, line, pt} from "../../shared/geo.ts";

const ink = "#101b32";
const amber = "#fbbf24";
const mint = "#5eead4";
const routes = fc([
	line(
		"east",
		[
			[10.503, 52.26],
			[10.516, 52.26],
			[10.526, 52.266],
			[10.538, 52.266],
			[10.548, 52.272],
		],
		{stroke: amber},
	),
	line(
		"west",
		[
			[10.507, 52.273],
			[10.514, 52.273],
			[10.526, 52.266],
			[10.537, 52.259],
			[10.546, 52.259],
		],
		{stroke: mint},
	),
	pt("wharf", 10.503, 52.26, {name: "Wharf"}),
	pt("mills", 10.516, 52.26, {name: "Mills"}),
	pt("park", 10.507, 52.273, {name: "West Park"}),
	pt("central", 10.526, 52.266, {name: "Central"}),
	pt("opera", 10.538, 52.266, {name: "Opera"}),
	pt("hill", 10.548, 52.272, {name: "Hilltop"}),
	pt("lake", 10.546, 52.259, {name: "Lake"}),
]);
const framing = {padding: [58, 50, 40, 50], duration: 0, skipIfInView: false};
const config = {
	...map(
		{
			lines: vectorLayer("lines", true, false, {}, "features", {
				fitAllFeaturesInView: "once",
				fitFeaturesInViewOptions: framing,
				keepAllFeaturesInView: true,
				keepFeaturesInViewOptions: framing,
			}),
		},
		bsView(14, 11, 18, [10.526, 52.266]),
	),
	...features({lines: plain(routes)}),
};
const options: CreateOptions = {
	lang: "en",
	plugins: [
		["lang", createLangPlugin()],
		["olProxy", createOlProxyPlugin()],
	],
};
const style: MapsightStyleFunction = (_env, feature) => {
	const color = String(feature.get("stroke") ?? "");
	if (color) return new Style({stroke: new Stroke({color, width: 7})});
	return new Style({
		zIndex: 1,
		image: new CircleStyle({
			radius: 7,
			fill: new Fill({color: ink}),
			stroke: new Stroke({color: "white", width: 3}),
		}),
		text: new Text({
			text: String(feature.get("name")),
			font: "bold 14px sans-serif",
			offsetY: -22,
			fill: new Fill({color: "white"}),
			stroke: new Stroke({color: ink, width: 4}),
		}),
	});
};

function PrintControls() {
	const controller = useMapController();
	const {fitLayer} = useMapActions();
	const [message, setMessage] = useState("Pan or zoom to crop the poster.");
	function download() {
		const olMap = controller?.getMap();
		olMap?.renderSync();
		// One local vector layer, no remote tile images or attribution overlays.
		const layer = olMap
			?.getViewport()
			?.querySelector<HTMLCanvasElement>(".ol-layer canvas");
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		if (!layer?.width || !ctx) {
			setMessage("The map is still drawing. Try again in a moment.");
			return;
		}
		canvas.width = layer.width;
		canvas.height = layer.height;
		ctx.fillStyle = ink;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(layer, 0, 0);
		const link = document.createElement("a");
		link.href = canvas.toDataURL("image/png");
		link.download = "night-lines.png";
		link.click();
		setMessage(`PNG prepared · ${canvas.width} × ${canvas.height} px`);
	}
	return (
		<footer className="flex flex-wrap items-center gap-3 border-t border-slate-700 p-4 text-sm">
			<span className="mr-auto text-slate-200" role="status">
				{message}
			</span>
			<button
				className="rounded-lg border border-slate-500 px-4 py-2"
				type="button"
				onClick={() =>
					fitLayer("lines", {
						...framing,
						duration: 300,
					})
				}
			>
				Fit all stops
			</button>
			<button
				className="rounded-lg bg-amber-300 px-4 py-2 font-bold text-slate-950"
				type="button"
				onClick={download}
			>
				Download PNG
			</button>
		</footer>
	);
}

export default function NightLinesPngDemo() {
	return (
		<Instance
			styleFunction={style}
			baseMapsightConfig={config}
			createOptions={options}
		>
			<div
				className="flex h-full min-h-[500px] flex-col text-white"
				style={{backgroundColor: ink}}
			>
				<header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
					<h2 className="text-3xl font-black tracking-tighter uppercase">
						Night lines
					</h2>
					<p className="flex gap-4 font-mono text-xs">
						<span style={{color: amber}}>N1 · Hilltop</span>
						<span style={{color: mint}}>N2 · Lake</span>
					</p>
				</header>
				<div className="min-h-72 flex-1">
					<MapsightMap
						mapTitle="Night lines route diagram"
						style={{backgroundColor: ink}}
					/>
				</div>
				<PrintControls />
			</div>
		</Instance>
	);
}
