import {useSelector} from "react-redux";

import type {FlatStyleLike} from "ol/style/flat";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";
import {
	highlightSelectionSelector,
	selectSelectionSelector,
} from "@mapsight/ui/store/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";
import {seededRandom, vectorSource, webglOptions} from "./webgl.ts";

const random = seededRandom(45);
const sensors = Array.from({length: 4000}, (_, i) => {
	const alert = random() < 0.15;
	return pt(
		`Node ${i + 1}`,
		10.46 + random() * 0.135,
		52.235 + random() * 0.068,
		{
			status: alert ? "alert" : "ok",
			mapsightIconId: alert
				? "fa-tower-broadcast/#c2410c"
				: "fa-wifi/#0369a1",
			markerCaption: `Node ${i + 1}`,
		},
	);
});

const webglStyle: FlatStyleLike = {
	"circle-radius": ["match", ["get", "status"], "alert", 5, 3.5],
	"circle-fill-color": [
		"match",
		["get", "status"],
		"alert",
		"#ea580c",
		"#0284c7",
	],
	"circle-stroke-color": "#fff",
	"circle-stroke-width": 0.75,
};

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			dots: {
				type: "WebGLVectorLayer",
				options: {
					visible: true,
					webglStyle,
					source: vectorSource("sensors"),
					selections: {
						mousedown: "select",
						touch: "select",
						mouseover: "highlight",
					},
				},
			},
			// Only the selected and hovered points need full canvas icons.
			icons: interactiveFeatures("sensors", true, {}, "features", {
				featureSelections: ["select", "highlight"],
				canAnimate: false,
				canCluster: false,
				useSelectionOverlay: false,
			}),
		},
		bsView(13),
	),
	...features({sensors: plain(fc(sensors))}),
};

function SensorControls() {
	const [visible, setVisible] = useLayerVisibility("icons");
	const hovered = useSelector(highlightSelectionSelector)?.features?.[0];
	const selected = useSelector(selectSelectionSelector)?.features?.[0];
	return (
		<MapPanel>
			<label className="flex items-center gap-2 font-semibold">
				<input
					type="checkbox"
					className="accent-emerald-700"
					checked={visible}
					onChange={(event) => setVisible(event.target.checked)}
				/>
				Highlight with canvas icons
			</label>
			<span className="text-sky-800">● Online</span>
			<span className="text-orange-800">● Alert</span>
			<span className="ml-auto text-slate-600">
				Hover · {hovered ?? "—"}
			</span>
			<span className="rounded-full bg-sky-100 px-3 py-1 font-medium text-sky-900">
				{selected ?? "Select a sensor"}
			</span>
		</MapPanel>
	);
}

export default function HybridWebglCssSelectionDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={webglOptions}
		>
			<SensorControls />
		</Instance>
	);
}
