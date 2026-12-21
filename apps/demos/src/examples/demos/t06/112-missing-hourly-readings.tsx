import {useState} from "react";

import {
	TimeSeriesChart,
	prepareChartValues,
	useLastValues,
	useStations,
} from "@mapsight/count-aggregator-ui";

import {CityShell} from "./city-shell.tsx";

const appId = "peopleCount";
const hourly = {stationIds: [202], resolution: "hourly", limit: 12} as const;

function CountChart() {
	const [showGaps, setShowGaps] = useState(true);
	const stations = useStations(appId);
	const data = useLastValues(appId, hourly);
	const {chartSeries} = prepareChartValues(
		hourly.stationIds,
		data,
		["sum"],
		"sum",
	);
	const samples = chartSeries?.[0]?.values;
	if (!data) return <p role="status">Loading pedestrian counts…</p>;
	if (!samples?.length)
		return <p role="status">No readings in this window.</p>;

	return (
		<>
			<header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sky-50 p-4 text-sky-950">
				<div>
					<h2 className="text-lg font-bold">
						{stations?.get(hourly.stationIds[0])?.label} ·
						Pedestrians
					</h2>
					<p>
						{samples.length} of {hourly.limit} hourly readings
						available
					</p>
				</div>
				<label className="flex items-center gap-2 font-medium">
					<input
						type="checkbox"
						className="accent-sky-900"
						checked={showGaps}
						onChange={(e) => setShowGaps(e.target.checked)}
					/>
					Break the line at missing hours
				</label>
			</header>
			<TimeSeriesChart
				appId={appId}
				type="line"
				selectedStationIds={hourly.stationIds}
				stationsById={stations}
				resolution={hourly.resolution}
				chartSeries={chartSeries}
				breakAtGaps={showGaps}
				startDate={samples[0]!.date}
				endDate={samples.at(-1)!.date}
				className="h-80"
			/>
			<p className="mt-4 text-sm text-slate-700" role="status">
				{showGaps
					? "The gap marks two hours without a reading."
					: "The line crosses the gap without adding any readings."}
			</p>
		</>
	);
}

export default function MissingHours() {
	return (
		<CityShell className="bg-white p-5">
			<CountChart />
		</CityShell>
	);
}
