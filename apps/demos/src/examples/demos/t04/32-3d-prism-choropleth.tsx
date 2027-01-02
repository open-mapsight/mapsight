import {useState} from "react";

import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

function block(
	name: string,
	x: number,
	y: number,
	solarKwh: number,
	fill: string,
) {
	return poly(
		name,
		[
			[
				[x - 0.004, y + 0.0004],
				[x - 0.0015, y - 0.0015],
				[x + 0.004, y - 0.0004],
				[x + 0.0015, y + 0.0015],
				[x - 0.004, y + 0.0004],
			],
		],
		{name, solarKwh, fill},
	);
}

const data = fc([
	block("North", 10.5155, 52.274, 365, "#f97316"),
	block("Campus", 10.527, 52.274, 480, "#e11d48"),
	block("Park", 10.5385, 52.274, 215, "#14b8a6"),
	block("Market", 10.5155, 52.264, 260, "#84cc16"),
	block("Station", 10.527, 52.264, 155, "#0ea5e9"),
	block("East", 10.5385, 52.264, 310, "#fbbf24"),
]);

const initialScale = 1.2;

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			prisms: vectorLayer(
				"prisms",
				true,
				false,
				{},
				{style: "prisms", heightScale: initialScale},
			),
		},
		bsView(initialZoom(14), 12, 15, [10.5268, 52.2704]),
	),
	...features({prisms: plain(data)}),
};

function HeightScale() {
	const {setLayerStyle} = useMapActions();
	const [scale, setScale] = useState(initialScale);
	function change(heightScale: number) {
		setScale(heightScale);
		setLayerStyle("prisms", {style: "prisms", heightScale});
	}

	return (
		<label className="flex items-center gap-3 bg-violet-50 px-4 py-3 text-[14px] font-medium text-violet-950">
			Prism height
			<input
				type="range"
				min={0}
				max={2}
				step={0.1}
				value={scale}
				aria-valuetext={`${scale.toFixed(1)}×`}
				className="min-w-0 accent-violet-700"
				onChange={(event) => change(event.currentTarget.valueAsNumber)}
			/>
			<span aria-hidden="true">{scale.toFixed(1)}×</span>
		</label>
	);
}

export default function SolarPrisms() {
	return (
		<VectorMap config={config}>
			<HeightScale />
		</VectorMap>
	);
}
