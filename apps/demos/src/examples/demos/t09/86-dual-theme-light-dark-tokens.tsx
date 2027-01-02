import {useState} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function node(
	id: string,
	lon: number,
	lat: number,
	name: string,
	load: string,
) {
	return pt(id, lon, lat, {
		name,
		mapsightIconId: `${id}/#0e7490`,
		listInformation: load,
		description: load,
	});
}

const nodes = fc([
	node("01", 10.526, 52.269, "City fiber exchange", "40 Gbps · 62% load"),
	node("02", 10.541, 52.274, "East relay", "10 Gbps · 81% load"),
	node("03", 10.511, 52.261, "West tower", "25 Gbps · 34% load"),
]);
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			nodes: interactiveFeatures(
				"nodes",
				true,
				metaData("Network nodes", null, true),
			),
		},
		bsView(13),
	),
	...features({nodes: plain(nodes)}),
	...featureList("nodes", true),
};

export default function ThemeDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: createDefaultPlugins(),
		uiState: {
			map: {show: true},
			list: {show: true, filterControl: false, sortControl: false},
			pageTitle: {show: false},
			searchInMap: false,
		},
	}));

	const [night, setNight] = useState(true);
	return (
		<div data-ms-theme={night ? "dark" : "light"}>
			<header className="flex items-center justify-between gap-2 p-4">
				<strong className="text-lg">Network control</strong>
				<button
					type="button"
					aria-pressed={night}
					onClick={() => setNight(!night)}
					className="rounded-full border px-4 py-2 font-semibold"
				>
					Night mode · {night ? "On" : "Off"}
				</button>
			</header>
			<Instance
				baseMapsightConfig={config}
				createOptions={options}
				styleFunction={examplesStyle}
			>
				<App />
			</Instance>
		</div>
	);
}
