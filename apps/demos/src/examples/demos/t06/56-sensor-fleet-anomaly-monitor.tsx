import {
	createCountAggregatorClient,
	getLastValues,
} from "@mapsight/count-aggregator-api";
import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {QueryClient, useQuery} from "@tanstack/react-query";

import {bsView, pt} from "../../shared/geo.ts";
import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";
import {stationMap, useStationOptions} from "./station-map.ts";

const client = createCountAggregatorClient(SMART_CITY_API);
const queryClient = new QueryClient();

async function loadFleet(signal: AbortSignal) {
	const type = "peopleCount";
	const {features} = await client["count-aggregator.public.stations.geojson"](
		{
			queries: {type, flat: true, includeEmpty: true},
			signal,
		},
	);
	const stationIds = features.map(
		({properties}) => properties.countAggregatorStationId,
	);
	const limit = 24;
	const series = await getLastValues(
		client,
		{type, stationIds, resolution: "hourly", limit},
		{signal},
	);

	const stations = features.map(({properties, geometry}) => {
		const samples =
			series[properties.countAggregatorStationId]?.values ?? [];
		const missing = limit - samples.length;
		const status = !samples.length
			? "No readings"
			: missing
				? `${missing} missing`
				: "Complete";
		const color = !samples.length
			? "#b91c1c"
			: missing
				? "#b45309"
				: "#047857";
		const count = samples.reduce((sum, point) => sum + (point.sum ?? 0), 0);
		const [lon, lat] = geometry.coordinates as [number, number];
		return pt(properties.id, lon, lat, {
			name: properties.name,
			mapsightIconId: `fa-tower-broadcast/${color}`,
			markerCaption: status,
			listInformation: status,
			description: samples.length
				? `<strong>${samples.length} of 24 hourly readings</strong><p>${count.toLocaleString()} pedestrians recorded during those hours.</p>`
				: "<strong>No measurements received.</strong><p>This counter has no data. Its pedestrian total is unknown.</p>",
		});
	});
	return stationMap(stations, bsView(15, 10, 18, [10.527, 52.265]));
}

export default function SensorFleet() {
	const {data, isError} = useQuery(
		{
			queryKey: ["pedestrian-fleet"],
			queryFn: ({signal}) => loadFleet(signal),
			retry: 1,
		},
		queryClient,
	);
	const options = useStationOptions(data?.firstId, null);
	if (isError) return <p role="alert">Could not load counter readings.</p>;
	if (!data) return <p role="status">Checking counters…</p>;
	return (
		<>
			<div className="flex flex-wrap gap-4 bg-slate-50 p-4 font-medium">
				<strong>Hourly readings · last 24 hours</strong>
				<span className="text-emerald-800">● Complete</span>
				<span className="text-amber-800">● Missing hours</span>
				<span className="text-red-700">● No readings</span>
			</div>
			<Instance {...data.mapProps} createOptions={options}>
				<App />
			</Instance>
		</>
	);
}
