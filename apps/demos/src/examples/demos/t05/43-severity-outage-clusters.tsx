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

const zones = [
	{name: "Nordstadt", lon: 10.528, lat: 52.283, homes: [420, 85, 30, 18]},
	{name: "Hauptbahnhof", lon: 10.541, lat: 52.253, homes: [140, 95, 40, 25]},
	{name: "Innenstadt", lon: 10.522, lat: 52.264, homes: [310, 20, 12, 55]},
	{name: "Weststadt", lon: 10.483, lat: 52.258, homes: [110, 34, 60, 28]},
	{name: "Riddagshausen", lon: 10.576, lat: 52.269, homes: [14, 11, 9, 18]},
];

const severity = (homes: number) =>
	homes >= 200 ? "critical" : homes >= 50 ? "warning" : "info";
const outages = zones.flatMap(({name, lon, lat, homes}) =>
	homes.map((count, i) =>
		pt(
			`${name}-${i}`,
			lon + (i % 2 ? 0.002 : -0.002),
			lat + (i < 2 ? 0.0015 : -0.0015),
			{
				name,
				homes: count,
				severity: severity(count),
			},
		),
	),
);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			outages: interactiveFeatures(
				"outages",
				true,
				{},
				"outageClusters",
				{
					...initialFit(13),
					clusterFeatures: true,
					clusterFeaturesOptions: {distance: 42},
				},
			),
		},
		bsView(13),
	),
	...features({outages: plain(fc(outages))}),
};

function outageImpact(cluster: Record<string, unknown>) {
	const members = cluster.clusterFeatures as OlFeature[];
	const counts = members.map((outage) => Number(outage.get("homes")));
	return {
		...cluster,
		maxSeverity: severity(Math.max(...counts)),
		affectedLabel: String(counts.reduce((sum, count) => sum + count, 0)),
	};
}

const options: CreateOptions = {
	lang: "en",
	plugins: [
		...createDefaultPlugins(),
		[
			"worstOutage",
			{
				afterCreate({store}) {
					getMapController(
						store,
					)?.setClusterFeaturePropertiesFunction(outageImpact);
				},
			},
		],
	],
	uiState: {map: {show: true}},
};

function OutageLegend() {
	const {selectedId: id} = useFeatureSelection();
	const incident = outages.find((outage) => outage.id === id)?.properties;
	return (
		<MapPanel>
			<div>
				<strong>Affected homes</strong>
				<div className="text-slate-600">
					{incident
						? `${incident.name as string} · ${Number(incident.homes)} homes`
						: "Color shows the largest single outage."}
				</div>
			</div>
			<span className="text-sky-800">● Under 50</span>
			<span className="text-amber-800">● 50–199</span>
			<span className="text-red-800">● 200+</span>
			<OverviewButton layer="outages" maxZoom={13} />
		</MapPanel>
	);
}

export default function SeverityOutageClustersDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<OutageLegend />
		</Instance>
	);
}
