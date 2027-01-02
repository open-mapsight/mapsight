import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";

import "@mapsight/count-aggregator-ui/styles.css";

import {useEffect, useRef} from "react";
import {useSelector} from "react-redux";

import {createCountAggregatorClient} from "@mapsight/count-aggregator-api";
import {mountSmartCityMetrics} from "@mapsight/count-aggregator-ui";
import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";
import {QueryClient, useQuery} from "@tanstack/react-query";

import {bsView, pt} from "../../shared/geo.ts";
import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";
import {stationMap, useStationOptions} from "./station-map.ts";

const client = createCountAggregatorClient(SMART_CITY_API);
const queryClient = new QueryClient();

async function loadHubs(signal: AbortSignal) {
	const {features} = await client["count-aggregator.public.stations.geojson"](
		{signal},
	);
	const hubs = features.filter(
		({properties}) => properties.childStations?.length,
	);
	const points = hubs.map(({properties, geometry}) => {
		const [lon, lat] = geometry.coordinates as [number, number];
		return pt(properties.id, lon, lat, properties);
	});
	return {
		hubs,
		...stationMap(points, bsView(12.5, 10, 18, [10.518, 52.282])),
	};
}

function HubDetails({
	hubs,
}: Pick<Awaited<ReturnType<typeof loadHubs>>, "hubs">) {
	const {select} = useFeatureSelection();
	const selected = useSelector(selectedFeatureSelector);
	const active = hubs.find(({properties}) => properties.id === selected?.id);
	const panel = useRef<HTMLDivElement>(null);

	useEffect(() => {
		// Defer nested React root changes until the parent commit has finished.
		const frame = requestAnimationFrame(() =>
			mountSmartCityMetrics(panel.current, {apiBaseUrl: SMART_CITY_API}),
		);
		return () => {
			cancelAnimationFrame(frame);
			queueMicrotask(() => mountSmartCityMetrics(null));
		};
	}, [active]);

	return (
		<aside className="min-w-0 overflow-y-auto p-4">
			<h2 className="text-lg font-bold">Sensor hubs</h2>
			<div className="my-3 flex flex-wrap gap-2">
				{hubs.map(({properties: {id, name}}) => (
					<button
						key={id}
						type="button"
						aria-pressed={selected?.id === id}
						onClick={() => select(id)}
						className="rounded-full border border-sky-800 px-3 py-1 text-sky-900 aria-pressed:bg-sky-800 aria-pressed:text-white"
					>
						{name}
					</button>
				))}
			</div>
			{!active && <p>Choose a hub to see its measurements.</p>}
			<div ref={panel} className="space-y-3">
				{active?.properties.childStations?.map((child) => (
					<div
						key={child.id}
						className="js-ms3-smart-city-metric"
						data-ms3-station-type={child.countAggregatorType}
						data-ms3-station-id={child.countAggregatorStationId}
						data-ms3-station-label={child.typeLabel}
					/>
				))}
			</div>
		</aside>
	);
}

export default function StationHubs() {
	const {data, isError} = useQuery(
		{
			queryKey: ["grouped-stations"],
			queryFn: ({signal}) => loadHubs(signal),
			retry: 1,
		},
		queryClient,
	);
	const options = useStationOptions(data?.firstId, null);
	if (isError) return <p role="alert">Could not load station hubs.</p>;
	if (!data) return <p role="status">Loading hubs…</p>;
	return (
		<Instance {...data.mapProps} createOptions={options}>
			<div className="grid h-full md:grid-cols-[1.3fr_1fr]">
				<MapFrame className="min-h-72" mapTitle="Grouped sensor hubs" />
				<HubDetails hubs={data.hubs} />
			</div>
		</Instance>
	);
}
