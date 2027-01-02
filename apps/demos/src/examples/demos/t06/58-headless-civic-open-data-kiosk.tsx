import {useState} from "react";

import {
	buildLastValuesCsvExportUrl,
	buildRawValuesCsvExportUrl,
} from "@mapsight/count-aggregator-api";
import {
	CountAggregatorProvider,
	createStationTypeAppsConfig,
	useLastValues,
	useRawValues,
	useStationTypesQuery,
	useStationsQuery,
} from "@mapsight/count-aggregator-ui/headless";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";

import {SMART_CITY_API} from "../../shared/smart-city-mock.ts";

const type = "bicycleSensorTotal";
const client = new QueryClient();

function Readings() {
	const {data: stations, isError} = useStationsQuery(type);
	const [stationIds, setIds] = useState([1, 3]);
	const [raw, setRaw] = useState(false);
	const dailyRequest = {
		type,
		stationIds,
		resolution: "daily",
		limit: 7,
	} as const;
	const rawRequest = {type, stationIds, limit: 24, order: "desc"} as const;
	const daily = useLastValues(type, dailyRequest, {enabled: !raw});
	const samples = useRawValues(type, rawRequest, {enabled: raw});
	const csv = raw
		? buildRawValuesCsvExportUrl(SMART_CITY_API, rawRequest)
		: buildLastValuesCsvExportUrl(SMART_CITY_API, dailyRequest);

	const readings = (raw ? samples : daily)?.stationsById;
	const rows = stationIds
		.flatMap(
			(id) =>
				readings?.get(id)?.values.map((point) => ({...point, id})) ??
				[],
		)
		.sort((a, b) => b.date.getTime() - a.date.getTime());
	const peak = Math.max(1, ...rows.map((row) => row.value));
	const total = rows.reduce((sum, row) => sum + row.value, 0);

	if (isError) return <p role="alert">Could not load bicycle counters.</p>;
	return (
		<article className="min-h-full bg-[#f7f6ec] p-5 font-mono text-slate-950">
			<header className="flex flex-wrap items-center justify-between gap-3 border-b-2 pb-4">
				<div>
					<h2 className="text-sm font-bold tracking-widest uppercase">
						City cycle counts
					</h2>
					<p className="text-3xl font-bold">
						{readings ? total.toLocaleString() : "…"}{" "}
						<span className="text-sm">
							trips · {raw ? "6 hours" : "7 days"}
						</span>
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{[false, true].map((mode) => (
						<button
							key={String(mode)}
							type="button"
							aria-pressed={raw === mode}
							onClick={() => setRaw(mode)}
							className="border-2 border-slate-950 px-3 py-1 font-bold aria-pressed:bg-slate-950 aria-pressed:text-white"
						>
							{mode ? "Raw · 15 min" : "Daily"}
						</button>
					))}
					<a
						className="border-2 bg-lime-300 px-3 py-1 font-bold"
						href={csv}
						download
					>
						CSV ↓
					</a>
				</div>
			</header>
			<div className="flex flex-wrap gap-4 py-4">
				{Array.from(stations?.values() ?? [], ({id, label}) => (
					<label key={id}>
						<input
							type="checkbox"
							className="accent-slate-950"
							checked={stationIds.includes(id)}
							disabled={
								stationIds.length === 1 && stationIds[0] === id
							}
							onChange={(event) =>
								setIds(
									event.target.checked
										? [...stationIds, id]
										: stationIds.filter((x) => x !== id),
								)
							}
						/>{" "}
						{label}
					</label>
				))}
			</div>
			<table className="w-full text-left text-sm">
				<thead>
					<tr className="border-b-2">
						<th>Counter</th>
						<th>{raw ? "Time" : "Date"}</th>
						<th>Trips</th>
						<th aria-label="Relative volume" />
					</tr>
				</thead>
				<tbody>
					{rows.map(({id, date, value}) => (
						<tr
							key={`${id}-${date.getTime()}`}
							className="border-b border-slate-300"
						>
							<td className="py-2">{stations?.get(id)?.label}</td>
							<td className="whitespace-nowrap">
								{date
									.toISOString()
									.slice(0, raw ? 16 : 10)
									.replace("T", " ")}
							</td>
							<td className="px-2 font-bold">{value}</td>
							<td className="w-1/4">
								<div
									className="h-3 bg-slate-950"
									style={{width: `${(value / peak) * 100}%`}}
								/>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</article>
	);
}

function Kiosk() {
	const {data, isError} = useStationTypesQuery(SMART_CITY_API);
	if (isError) return <p role="alert">Could not load station types.</p>;
	if (!data) return <p role="status">Loading counters…</p>;
	const config = createStationTypeAppsConfig(data, {
		apiBaseUrl: SMART_CITY_API,
	});
	return (
		<CountAggregatorProvider config={config}>
			<Readings />
		</CountAggregatorProvider>
	);
}

export default function CivicKiosk() {
	return (
		<QueryClientProvider client={client}>
			<Kiosk />
		</QueryClientProvider>
	);
}
