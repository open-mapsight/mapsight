import {
	OverviewChartPanel,
	type Station,
	buildStationLabels,
} from "@mapsight/count-aggregator-ui";
import Instance from "@mapsight/ui/components/instance";
import MapsightMap from "@mapsight/ui/components/map";
import Attribution from "@mapsight/ui/components/map-overlay/attribution";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {CityShell} from "./city-shell.tsx";
import {useStationOptions} from "./station-map.ts";

const appId = "bicycleSensorTotal";
const shared = {label: "P+R Nord", typeName: appId, status: null};
const counters: Station[] = [
	{...shared, id: 1, originId: "BS-1", sectionDescription: "Radweg West"},
	{...shared, id: 2, originId: "BS-2", sectionDescription: "Ringweg Ost"},
];
const labels = buildStationLabels(counters);
const colors = ["#0369a1", "#be123c"];
const stations = new Map(counters.map((station) => [station.id, station]));
const locations = fc([
	pt("hub", 10.529, 52.284, {
		name: "P+R Nord",
		mapsightIconId: "pundr/#1e3a8a/#ffffff",
		markerCaption: "P+R Nord",
	}),
	pt("west", 10.526, 52.285, {
		name: labels.get(1),
		mapsightIconId: `bike/${colors[0]}`,
		markerCaption: "West",
	}),
	pt("east", 10.533, 52.283, {
		name: labels.get(2),
		mapsightIconId: `bike/${colors[1]}`,
		markerCaption: "East",
	}),
]);
const mapConfig = {
	...config.map(
		{osm: baseOsmLayer(), hub: interactiveFeatures("hub", true)},
		bsView(15.5, 11, 19, [10.529, 52.284]),
	),
	...config.features({hub: plain(locations)}),
};

export default function CommuterCounts() {
	const options = useStationOptions(undefined, null);
	return (
		<div className="grid h-full md:grid-cols-2">
			<div className="relative min-h-72">
				<Instance
					baseMapsightConfig={mapConfig}
					createOptions={options}
					styleFunction={examplesStyle}
				>
					<MapsightMap mapTitle="P+R Nord cycle counters" />
					<div className="absolute right-0 bottom-0 bg-white/90">
						<Attribution />
					</div>
				</Instance>
			</div>
			<CityShell className="space-y-4 p-5" theme={{chartColors: colors}}>
				<h2 className="text-lg font-bold">Cycling to P+R Nord</h2>
				{counters.map(({id}, i) => (
					<p
						key={id}
						className="font-semibold"
						style={{color: colors[i]}}
					>
						● {labels.get(id)}
					</p>
				))}
				<OverviewChartPanel
					appId={appId}
					stationIds={[1, 2]}
					stationsById={stations}
					charts={[
						{
							title: "Daily cyclists · 7 days",
							resolution: "daily",
							limit: 7,
							chartType: "column",
						},
					]}
					variant="plain"
					chartClassName="h-72"
				/>
			</CityShell>
		</div>
	);
}
