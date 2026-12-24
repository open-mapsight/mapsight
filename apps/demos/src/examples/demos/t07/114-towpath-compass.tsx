import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapView from "@mapsight/ui/hooks/useMapView";

import {baseOsmLayer, bsView, fc, line, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {mobileOptions} from "./mobile-options.ts";

const path: [number, number][] = [
	[10.522, 52.2689],
	[10.525, 52.2696],
	[10.528, 52.2686],
	[10.5316, 52.2689],
];
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			path: layer(
				"path",
				true,
				false,
				{},
				{style: "themed", ink: "#0f766e"},
			),
			gates: layer("gates", true),
		},
		bsView(15),
	),
	...features({
		path: plain(fc([line("towpath", path, {})])),
		gates: plain(
			fc([
				pt("west", ...path[0]!, {
					mapsightIconId: "W/#9f1239",
					markerCaption: "West gate",
				}),
				pt("east", ...path.at(-1)!, {
					mapsightIconId: "E/#0369a1",
					markerCaption: "East gate",
				}),
			]),
		),
	}),
};
const options = mobileOptions();

// Map rotation is clockwise in radians. To face east, turn the map left.
const headings = [
	["North up", 0],
	["East up", -Math.PI / 2],
	["West up", Math.PI / 2],
] as const;

function Compass() {
	const {setRotation} = useMapActions();
	const rotation = useMapView()?.rotation ?? 0;
	return (
		<div className="flex flex-wrap items-center gap-2 bg-teal-50 p-3 text-sm text-teal-950">
			{headings.map(([label, angle]) => (
				<button
					type="button"
					key={label}
					aria-pressed={rotation === angle}
					className="rounded-full bg-white px-3 py-2 font-semibold aria-pressed:bg-teal-900 aria-pressed:text-white"
					onClick={() => setRotation(angle)}
				>
					{label}
				</button>
			))}
			<span className="ml-auto flex items-center gap-1 font-bold">
				<span
					aria-hidden="true"
					className="text-xl"
					style={{transform: `rotate(${rotation}rad)`}}
				>
					↑
				</span>
				N
			</span>
		</div>
	);
}

export default function TowpathCompass() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Compass />
			<App />
		</Instance>
	);
}
