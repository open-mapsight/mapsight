import {useState} from "react";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

function road(name: string, los: string, points: [number, number][]) {
	return line(name, points, {name, los});
}

const segments = [
	road("West approach", "1", [
		[10.516, 52.268],
		[10.519, 52.2701],
		[10.524, 52.2704],
	]),
	road("Market street", "2", [
		[10.524, 52.2704],
		[10.5268, 52.2703],
		[10.528, 52.268],
	]),
	road("South approach", "4", [
		[10.528, 52.268],
		[10.5285, 52.266],
		[10.5274, 52.264],
	]),
	road("East approach", "3", [
		[10.528, 52.268],
		[10.5335, 52.2678],
		[10.5374, 52.269],
	]),
];

function TrafficControls() {
	const {updateFeatureProperty} = useFeatureSourceActions("traffic");
	const [rushHour, setRushHour] = useState(true);
	function toggle() {
		for (const {id, properties} of segments) {
			updateFeatureProperty(id, "los", rushHour ? "1" : properties.los);
		}
		setRushHour(!rushHour);
	}
	return (
		<>
			<label className="flex items-center gap-2 font-semibold">
				<input type="checkbox" checked={rushHour} onChange={toggle} />
				Rush hour
			</label>
			<span className="border-l-4 border-[#00b336] pl-2">1 · Clear</span>
			<span className="border-l-4 border-[#ff5200] pl-2">2 · Slow</span>
			<span className="border-l-4 border-[#ae0005] pl-2">
				3–4 · Queued
			</span>
		</>
	);
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			traffic: interactiveFeatures("traffic", true, {}, "traffic2"),
		},
		bsView(15, 10, 19, [10.5268, 52.2675]),
	),
	...config.features({traffic: plain(fc(segments))}),
};

export default function TrafficFlow() {
	return (
		<IconMap config={baseConfig}>
			<TrafficControls />
		</IconMap>
	);
}
