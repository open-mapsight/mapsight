import {
	type OverviewChartConfig,
	OverviewChartPanel,
	type StationType,
	useStations,
} from "@mapsight/count-aggregator-ui";

import {CityShell} from "./city-shell.tsx";

function WeatherCard({
	appId,
	id,
	...chart
}: OverviewChartConfig & {appId: StationType; id: number}) {
	const stations = useStations(appId);
	return (
		<OverviewChartPanel
			appId={appId}
			stationIds={[id]}
			charts={[chart]}
			stationsById={stations}
			chartClassName="h-72 xl:h-96"
		/>
	);
}

export default function WeatherWall() {
	return (
		<CityShell
			className="space-y-4 bg-slate-50 p-4"
			theme={{chartColors: ["#0369a1"]}}
		>
			<h2 className="rounded-lg bg-sky-950 px-4 py-3 font-semibold text-white">
				Storm watch · Braunschweig
			</h2>
			<div className="grid gap-4 lg:grid-cols-3">
				<WeatherCard
					appId="weatherLightnings"
					id={502}
					title="Lightning · 24 hours"
					resolution="hourly"
					limit={24}
					chartType="column"
				/>
				<WeatherCard
					appId="weatherLightingDistance"
					id={503}
					title="Nearest strike · 6 hours"
					resolution="15min"
					limit={24}
					chartType="line"
				/>
				<WeatherCard
					appId="weatherRain"
					id={501}
					title="Rainfall · 14 days"
					resolution="daily"
					limit={14}
					chartType="area"
				/>
			</div>
		</CityShell>
	);
}
