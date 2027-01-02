import {useState} from "react";

import type {FlatStyleLike} from "ol/style/flat";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {noopStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";
import {seededRandom, vectorSource, webglOptions} from "./webgl.ts";

const random = seededRandom(44);
const trees = Array.from({length: 8000}, (_, i) => {
	const lon = 10.455 + random() * 0.145;
	const lat = 52.232 + random() * 0.072;
	const age = Math.floor(5 + random() * 135);
	return pt(`tree-${i}`, lon, lat, {age, radius: 2 + age / 32});
});

const defaults = {minAge: 25, scale: 1};
const webglStyle: FlatStyleLike = [
	{
		filter: [">=", ["get", "age"], ["var", "minAge"]],
		style: {
			"circle-radius": ["*", ["get", "radius"], ["var", "scale"]],
			"circle-fill-color": [
				"interpolate",
				["linear"],
				["get", "age"],
				5,
				"#a3e635",
				75,
				"#16a34a",
				140,
				"#064e3b",
			],
			"circle-stroke-color": "#14532d",
			"circle-stroke-width": 0.6,
			"circle-opacity": 0.8,
		},
	},
];

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			canopy: {
				type: "WebGLVectorLayer",
				options: {
					visible: true,
					source: vectorSource("trees"),
					disableHitDetection: true,
					styleVariables: defaults,
					webglStyle,
				},
			},
		},
		bsView(13),
	),
	...features({trees: plain(fc(trees))}),
};

function CanopySliders() {
	const {setLayerOption} = useMapActions();
	const [variables, setVariables] = useState(defaults);
	const {minAge, scale} = variables;
	const count = trees.filter(
		(tree) => Number(tree.properties.age) >= minAge,
	).length;

	function update(next: typeof defaults) {
		setVariables(next);
		setLayerOption("canopy", "styleVariables", next);
	}

	return (
		<MapPanel>
			<label className="flex items-center gap-2 font-medium">
				Min. age
				<input
					className="accent-emerald-700"
					type="range"
					min={0}
					max={139}
					value={minAge}
					onChange={(e) =>
						update({...variables, minAge: e.target.valueAsNumber})
					}
				/>
				<span className="w-16 tabular-nums">{minAge} yr</span>
			</label>
			<label className="flex items-center gap-2 font-medium">
				Canopy size
				<input
					className="accent-emerald-700"
					type="range"
					min={0.5}
					max={2}
					step={0.1}
					value={scale}
					onChange={(e) =>
						update({...variables, scale: e.target.valueAsNumber})
					}
				/>
				<span className="tabular-nums">{scale.toFixed(1)}×</span>
			</label>
			<span className="ml-auto rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-900">
				{count.toLocaleString()} of {trees.length.toLocaleString()}{" "}
				trees match
			</span>
		</MapPanel>
	);
}

export default function WebglTreeCanopySlidersDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={noopStyle}
			createOptions={webglOptions}
		>
			<CanopySliders />
		</Instance>
	);
}
