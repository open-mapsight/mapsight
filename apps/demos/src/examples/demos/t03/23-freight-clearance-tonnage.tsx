import {useState} from "react";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const trucks = [
	{name: "Van", height: 2.6, mass: 3.5},
	{name: "Box truck", height: 3.4, mass: 7.5},
	{name: "Semi", height: 4, mass: 40},
] as const;

const bridges = [
	["West arch", 10.522, 52.271, "height", 3.2],
	["Rail viaduct", 10.5316, 52.271, "height", 3.8],
	["Mill bridge", 10.522, 52.2665, "mass", 5],
	["Canal bridge", 10.5316, 52.2665, "mass", 12],
] as const;

type Truck = (typeof trucks)[number];

function limits(truck: Truck) {
	return fc(
		bridges.map(([name, lon, lat, kind, limit]) => {
			const height = kind === "height";
			const icon = height ? "hoehenbeschraenkung" : "tonnage";
			const over = truck[kind] > limit;
			return pt(name, lon, lat, {
				name,
				type: "default",
				...(height
					? {height_restriction: limit}
					: {mass_restriction: `${limit} t`}),
				mapsightIconId: icon + (over ? "///#dc2626" : "///#94a3b8"),
				description: over
					? "Over the posted limit."
					: "Within the posted limit.",
			});
		}),
	);
}

function TruckPicker() {
	const {setData} = useFeatureSourceActions("bridges");
	const [truck, setTruck] = useState<Truck>(trucks[1]);
	const count = bridges.filter(
		([, , , kind, limit]) => truck[kind] > limit,
	).length;
	return (
		<>
			<select
				className="rounded-md border border-slate-300 p-1"
				aria-label="Vehicle"
				value={truck.name}
				onChange={(event) => {
					const next = trucks[event.target.selectedIndex]!;
					setTruck(next);
					setData(limits(next));
				}}
			>
				{trucks.map(({name, height, mass}) => (
					<option key={name} value={name}>
						{name} · {height} m · {mass} t
					</option>
				))}
			</select>
			<output
				className={
					count
						? "font-semibold text-red-700"
						: "font-semibold text-emerald-800"
				}
			>
				{count} over limit
			</output>
		</>
	);
}

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), bridges: interactiveFeatures("bridges", true)},
		bsView(15),
	),
	...config.features({bridges: plain(limits(trucks[1]))}),
};

export default function BridgeLimits() {
	return (
		<IconMap config={baseConfig}>
			<TruckPicker />
		</IconMap>
	);
}
