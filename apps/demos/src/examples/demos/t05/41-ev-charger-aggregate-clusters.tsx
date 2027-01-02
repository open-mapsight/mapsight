import type OlFeature from "ol/Feature";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import {getMapController} from "@mapsight/ui/hooks/useMapController";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel, OverviewButton, initialFit} from "./map-panel.tsx";

const hubs = [
	{name: "Innenstadt", lon: 10.525, lat: 52.264, free: [4, 3, 2, 4, 2, 3]},
	{name: "Campus", lon: 10.531, lat: 52.275, free: [2, 1, 0, 1, 2, 0]},
	{name: "Hauptbahnhof", lon: 10.54, lat: 52.253, free: [0, 0, 0, 0, 0, 0]},
	{name: "Weststadt", lon: 10.486, lat: 52.257, free: [1, 0, 2, 0, 1, 1]},
	{name: "Volkmarode", lon: 10.582, lat: 52.286, free: [3, 4, 2, 3, 4, 2]},
];

const baysPerStation = 4;
const stations = hubs.flatMap(({name, lon, lat, free}) =>
	free.map((bays, i) => {
		const angle = (2 * Math.PI * i) / free.length;
		return pt(
			`${name}-${i}`,
			lon + 0.003 * Math.cos(angle),
			lat + 0.002 * Math.sin(angle),
			{
				name: `${name} · Station ${i + 1}`,
				free: bays,
				status: bays ? "available" : "busy",
			},
		);
	}),
);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			ev: interactiveFeatures("ev", true, {}, "evClusters", {
				...initialFit(13),
				clusterFeatures: true,
				clusterFeaturesOptions: {distance: 48},
			}),
		},
		bsView(13),
	),
	...features({ev: plain(fc(stations))}),
};

function availableBays(cluster: Record<string, unknown>) {
	const members = cluster.clusterFeatures as OlFeature[];
	const free = members.reduce(
		(sum, station) => sum + Number(station.get("free")),
		0,
	);
	const share = free / (members.length * baysPerStation);
	return {
		...cluster,
		availBadge: String(free),
		availTier: !free ? "full" : share < 0.4 ? "mid" : "high",
	};
}

const options: CreateOptions = {
	lang: "en",
	plugins: [
		...createDefaultPlugins(),
		[
			"freeBays",
			{
				afterCreate({store}) {
					getMapController(
						store,
					)?.setClusterFeaturePropertiesFunction(availableBays);
				},
			},
		],
	],
	uiState: {map: {show: true}},
};

function Availability() {
	const {selectedId: id} = useFeatureSelection();
	const station = stations.find((s) => s.id === id)?.properties;
	return (
		<MapPanel>
			<strong>Free bays</strong>
			<span className="text-green-800">● 40% or more</span>
			<span className="text-amber-800">● 1–39%</span>
			<span className="text-red-700">● Full</span>
			<span aria-live="polite">
				{station
					? `${station.name as string} · ${Number(station.free)} of ${baysPerStation} free`
					: "Open a cluster to inspect a station."}
			</span>
			<OverviewButton layer="ev" maxZoom={13} />
		</MapPanel>
	);
}

export default function EvChargerAggregateClustersDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<Availability />
		</Instance>
	);
}
