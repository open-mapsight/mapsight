import {useState} from "react";

import MapsightIcon from "@mapsight/ui/components/mapsight-icon/mapsight-icon";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const phases = [
	["Planned", "///#2563eb"],
	["Active", "///#dc2626"],
	["Night shift", "/#fef3c7//#b45309"],
] as const;

const sites = [
	["baustelle", "Roadworks", 10.522, 52.271],
	["ampel", "Temporary signals", 10.5268, 52.2668],
	["vollsperrung", "Road closure", 10.5316, 52.271],
] as const;

const signs = sites.map(([id, name, lon, lat]) =>
	pt(id, lon, lat, {
		name,
		markerCaption: name,
		mapsightIconId: id + phases[0][1],
	}),
);

function PhasePicker() {
	const {updateFeatureProperty} = useFeatureSourceActions("works");
	const [active, setActive] = useState<string>(phases[0][0]);

	function changePhase(label: string, suffix: string) {
		setActive(label);
		for (const [id] of sites) {
			updateFeatureProperty(id, "mapsightIconId", id + suffix);
		}
	}

	return phases.map(([label, suffix]) => (
		<button
			key={label}
			type="button"
			aria-pressed={active === label}
			onClick={() => changePhase(label, suffix)}
			className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 px-3 py-1 aria-pressed:bg-slate-900 aria-pressed:text-white"
		>
			<MapsightIcon id={"baustelle" + suffix} height={24} />
			{label}
		</button>
	));
}

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), works: interactiveFeatures("works", true)},
		bsView(15),
	),
	...config.features({works: plain(fc(signs))}),
};

export default function RoadworksSigns() {
	return (
		<IconMap config={baseConfig}>
			<PhasePicker />
		</IconMap>
	);
}
