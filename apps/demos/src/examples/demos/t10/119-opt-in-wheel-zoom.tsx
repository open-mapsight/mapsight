import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import useMapInteraction from "@mapsight/ui/hooks/useMapInteraction";
import useMapZoom from "@mapsight/ui/hooks/useMapZoom";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const bridges = fc([
	pt("mill", 10.522, 52.271, {
		mapsightIconId: "A/#0369a1",
		markerCaption: "Mill bridge",
	}),
	pt("park", 10.531, 52.267, {
		mapsightIconId: "B/#0369a1",
		markerCaption: "Park bridge",
	}),
]);
const config = {
	...map({osm: baseOsmLayer(), bridges: layer("bridges", true)}, bsView(15)),
	...features({bridges: plain(bridges)}),
};
// Leave dragging, pinch and keyboard controls available while reading.
config.map.interactions = {
	...config.map.interactions,
	MouseWheelZoom: {
		type: "MouseWheelZoomInteraction",
		options: {active: false, constrainResolution: true},
	},
};

function WheelControl() {
	const {zoom} = useMapZoom();
	const [active, setActive] = useMapInteraction("MouseWheelZoom");
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950 px-4 py-3 text-white">
			<label className="flex items-center gap-2 font-semibold">
				<input
					type="checkbox"
					checked={active}
					onChange={(event) => setActive(event.target.checked)}
				/>
				Zoom with the mouse wheel
			</label>
			<span className="font-mono">Zoom {zoom}</span>
		</div>
	);
}

export default function BridgeWalk() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={embedOptions}
			styleFunction={examplesStyle}
		>
			<article className="mx-auto flex h-full max-w-3xl flex-col gap-3 p-4 text-slate-900">
				<h2 className="font-serif text-3xl">Between two bridges</h2>
				<p>
					Scroll over the map to keep reading. Turn on wheel zoom to
					explore the riverbank.
				</p>
				<div className="flex min-h-96 flex-1 flex-col overflow-hidden rounded-lg">
					<WheelControl />
					<MapFrame
						className="min-h-72 flex-1"
						mapTitle="Mill bridge to Park bridge"
					/>
				</div>
				<p>
					Start at Mill bridge (A) and follow the towpath southeast to
					Park bridge (B).
				</p>
			</article>
		</Instance>
	);
}
