import {useState} from "react";

import App from "@mapsight/ui/components/app";
import {ErrorBoundary} from "@mapsight/ui/components/error-boundary";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const stations = [
	{id: "A", name: "Oker Bridge", lon: 10.526, lat: 52.269, level: 134},
	{id: "B", name: "East Lock", lon: 10.539, lat: 52.273, level: 86},
	{id: "C", name: "West Gate", lon: 10.512, lat: 52.262, level: 112},
];
const gauges = fc(
	stations.map(({id, name, lon, lat}) =>
		pt(id, lon, lat, {name, mapsightIconId: `${id}/#0369a1`}),
	),
);
const config = {
	...map(
		{osm: baseOsmLayer(), gauges: interactiveFeatures("gauges", true)},
		bsView(13),
	),
	...features({gauges: plain(gauges)}),
	...featureList("gauges", true),
};
function WaterLevel({station}: {station: (typeof stations)[number]}) {
	const [failed, setFailed] = useState(false);
	if (failed) throw new Error("Simulated water level display failure");

	return (
		<div className="flex flex-wrap items-center gap-4 bg-sky-950 p-4 text-white">
			<strong>{station.name}</strong>
			<meter
				aria-label="River level in centimeters"
				min={0}
				max={200}
				value={station.level}
			/>
			<span className="font-mono text-lg text-sky-200">
				{station.level} cm
			</span>
			<button
				type="button"
				className="ml-auto rounded bg-white px-3 py-2 font-semibold text-rose-800"
				onClick={() => setFailed(true)}
			>
				Simulate failure
			</button>
		</div>
	);
}

function StationPanel() {
	const {selectedId: selected} = useFeatureSelection();
	const station = stations.find(({id}) => id === selected) ?? stations[0]!;
	return (
		<ErrorBoundary variant="region" resetKeys={[station.id]}>
			<WaterLevel station={station} />
		</ErrorBoundary>
	);
}

export default function RecoveryDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: createDefaultPlugins(),
		components: {MapOverlayTopRight: () => null},
		uiState: {
			map: {show: true},
			list: {show: true, filterControl: false, sortControl: false},
			searchInMap: false,
			pageTitle: {show: false},
		},
	}));

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<StationPanel />
			<div className="md:[&_.ms3-map-wrapper]:min-h-[340px]!">
				<App />
			</div>
		</Instance>
	);
}
