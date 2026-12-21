import {useState} from "react";

import type {FlatStyleLike} from "ol/style/flat";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {noopStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";
import {vectorSource, webglOptions} from "./webgl.ts";

// Simulated counts along twelve paths leading away from a concert.
const samples = Array.from({length: 120}, (_, i) => {
	const heading = ((i % 12) * Math.PI) / 6;
	const step = 3 + Math.floor(i / 12);
	const count = Math.round((18 + 12 * Math.cos(heading * 3)) * (14 - step));
	return pt(
		String(i),
		10.5268 + Math.sin(heading) * step * 0.002,
		52.2689 + Math.cos(heading) * step * 0.00122,
		{heading, count},
	);
});

const direction: FlatStyleLike = {
	"shape-points": 3,
	"shape-radius": 9,
	"shape-scale": [0.6, 1.15],
	"shape-rotation": ["get", "heading"],
	"shape-rotate-with-view": true,
	"shape-fill-color": "#075985",
	"shape-stroke-color": "#fff",
	"shape-stroke-width": 1,
};
const volume: FlatStyleLike = {
	"circle-radius": [
		"interpolate",
		["linear"],
		["get", "count"],
		0,
		3,
		330,
		13,
	],
	"circle-fill-color": "#be123c",
	"circle-stroke-color": "#fff",
	"circle-stroke-width": 1,
};
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			flow: {
				type: "WebGLVectorLayer",
				options: {
					visible: true,
					source: vectorSource("samples"),
					disableHitDetection: true,
					webglStyle: direction,
				},
			},
		},
		bsView(
			typeof window !== "undefined" && window.innerWidth < 640 ? 13 : 14,
		),
	),
	...features({samples: plain(fc(samples))}),
};

function SymbolSwitch() {
	const {setLayerOption} = useMapActions();
	const [mode, setMode] = useState("Direction");
	function switchStyle(label: string, style: FlatStyleLike) {
		setMode(label);
		setLayerOption("flow", "webglStyle", style);
	}
	return (
		<MapPanel>
			{Object.entries({Direction: direction, Volume: volume}).map(
				([label, next]) => (
					<button
						type="button"
						key={label}
						aria-pressed={mode === label}
						className="rounded border border-sky-800 px-3 py-1.5 font-semibold text-sky-900 aria-pressed:bg-sky-900 aria-pressed:text-white"
						onClick={() => switchStyle(label, next)}
					>
						{label}
					</button>
				),
			)}
			<span>
				{mode === "Volume"
					? "Larger circles mean more people."
					: "Triangles point in the direction of travel."}
			</span>
		</MapPanel>
	);
}

export default function ExitFlow() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={webglOptions}
			styleFunction={noopStyle}
		>
			<SymbolSwitch />
		</Instance>
	);
}
