import "@mapsight/traffic-style/pictograms-fontawesome";

import {useState} from "react";

import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const stations = [
	["River level", "fa-bridge-water", 10.5236, 52.2722, "1.7 m", "3.5 m"],
	[
		"Rain rate",
		"fa-cloud-showers-water",
		10.5312,
		52.2705,
		"1 mm/h",
		"48 mm/h",
	],
	["Wind speed", "fa-tree", 10.5226, 52.2673, "16 km/h", "94 km/h"],
	["Basin level", "fa-faucet-drip", 10.53, 52.2657, "34% full", "89% full"],
] as const;

function readings(storm: boolean) {
	return stations.map(([name, glyph, lon, lat, calm, peak]) => {
		const value = storm ? peak : calm;
		return pt(name, lon, lat, {
			name,
			mapsightIconId: glyph + (storm ? "/#be123c" : "/#0369a1"),
			markerCaption: value,
			markerCaptionColor: storm ? "#ffffff" : "#075985",
			markerCaptionHalo: storm ? "#9f1239" : "#ffffff",
			description: value,
		});
	});
}

function WeatherSwitch() {
	const {updateFeatures} = useFeatureSourceActions("weather");
	const [storm, setStorm] = useState(false);
	return (
		<>
			<button
				type="button"
				aria-pressed={storm}
				className="cursor-pointer rounded-full bg-sky-800 px-4 py-2 font-semibold text-white aria-pressed:bg-rose-800"
				onClick={() => {
					updateFeatures(readings(!storm));
					setStorm(!storm);
				}}
			>
				Simulate storm
			</button>
			<output>{storm ? "Storm peak" : "Calm conditions"}</output>
		</>
	);
}

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), weather: interactiveFeatures("weather", true)},
		bsView(15),
	),
	...config.features({weather: plain(fc(readings(false)))}),
};

export default function StormReadings() {
	return (
		<IconMap config={baseConfig}>
			<WeatherSwitch />
		</IconMap>
	);
}
