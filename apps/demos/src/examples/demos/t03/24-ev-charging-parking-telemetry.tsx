import {useState} from "react";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const sites = [
	["West garage", "parkhaus", 10.522, 52.2719],
	["Theatre chargers", "charging-station", 10.531, 52.2708],
	["Market deck", "tiefgarage", 10.5227, 52.2671],
	["Palace chargers", "charging-station", 10.5301, 52.2655],
] as const;

const snapshots = [
	{time: "08:00", spaces: [6, 1, 0, 4]},
	{time: "12:00", spaces: [1, 0, 3, 2]},
	{time: "17:00", spaces: [0, 3, 5, 1]},
] as const;

function availability(index: number) {
	const {time, spaces} = snapshots[index]!;
	return fc(
		sites.map(([name, icon, lon, lat], site) => {
			const free = spaces[site]!;
			const color =
				free === 0 ? "#b91c1c" : free < 3 ? "#b45309" : "#047857";
			const caption = free ? `${free} free` : "Full";
			return pt(name, lon, lat, {
				name,
				mapsightIconId: `${icon}/${color}/#ffffff`,
				markerCaption: caption,
				markerCaptionColor: color,
				description: `${caption} at ${time}.`,
			});
		}),
	);
}

function Snapshot() {
	const {setData} = useFeatureSourceActions("parking");
	const [index, setIndex] = useState(0);
	const {time, spaces} = snapshots[index]!;
	const total = spaces.reduce<number>((sum, free) => sum + free, 0);
	function advance() {
		const next = (index + 1) % snapshots.length;
		setData(availability(next));
		setIndex(next);
	}
	return (
		<>
			<output className="font-medium tabular-nums">
				{time} · {total} spaces free
			</output>
			<button
				type="button"
				onClick={advance}
				className="cursor-pointer rounded-full bg-emerald-800 px-4 py-2 font-semibold text-white"
			>
				Next reading →
			</button>
		</>
	);
}

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), parking: interactiveFeatures("parking", true)},
		bsView(15),
	),
	...config.features({parking: plain(availability(0))}),
};

export default function ChargingAvailability() {
	return (
		<IconMap config={baseConfig}>
			<Snapshot />
		</IconMap>
	);
}
