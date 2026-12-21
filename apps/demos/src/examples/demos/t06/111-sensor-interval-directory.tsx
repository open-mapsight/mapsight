import {useState} from "react";

import {
	type Resolution,
	groupStationTypesByCategory,
	resolveStationTypeDisplay,
	useStationTypes,
} from "@mapsight/count-aggregator-ui";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";

import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";

const client = new QueryClient();
const intervals = [
	["All", null],
	["15 minutes", "15min"],
	["Hourly", "hourly"],
	["Daily", "daily"],
] as const;

function Directory() {
	const {stationTypes, isError} = useStationTypes(SMART_CITY_API);
	const [interval, choose] = useState<Resolution | null>(null);
	if (isError) return <p role="alert">Could not load the station catalog.</p>;
	if (!stationTypes) return <p role="status">Loading station types…</p>;

	const matches = stationTypes.filter(
		(type) =>
			interval === null || type.supportedResolutions.includes(interval),
	);
	return (
		<article className="min-h-full bg-slate-50 p-5 text-slate-900">
			<header className="mb-5 flex flex-wrap items-center justify-between gap-3">
				<h2 className="text-xl font-bold">Sensor catalog</h2>
				<div
					className="flex flex-wrap gap-2"
					role="group"
					aria-label="Reporting interval"
				>
					{intervals.map(([label, key]) => (
						<button
							type="button"
							key={label}
							aria-pressed={interval === key}
							onClick={() => choose(key)}
							className="rounded-full border border-sky-800 px-3 py-1 text-sm font-medium text-sky-900 aria-pressed:bg-sky-900 aria-pressed:text-white"
						>
							{label}
						</button>
					))}
				</div>
				<output>
					{matches.length} of {stationTypes.length} measurements
				</output>
			</header>
			<div className="grid gap-4 md:grid-cols-2">
				{groupStationTypesByCategory(matches).map(
					({category, stationTypes}) => (
						<section
							key={category.id}
							className="rounded-lg border border-slate-200 bg-white p-4"
						>
							<h3 className="mb-2 font-semibold text-sky-900">
								{category.label}
							</h3>
							{stationTypes.map((entry) => {
								const {primaryMetricLabel, valueUnit} =
									resolveStationTypeDisplay(entry);
								return (
									<div
										key={entry.type}
										className="flex justify-between gap-2 border-t border-slate-200 py-2 text-sm"
									>
										<span>
											{primaryMetricLabel}{" "}
											{valueUnit && `(${valueUnit})`}
										</span>
										<span className="shrink-0 text-slate-600">
											{entry.station_count}{" "}
											{entry.station_count === 1
												? "station"
												: "stations"}
										</span>
									</div>
								);
							})}
						</section>
					),
				)}
			</div>
		</article>
	);
}

export default function SensorDirectory() {
	return (
		<QueryClientProvider client={client}>
			<Directory />
		</QueryClientProvider>
	);
}
