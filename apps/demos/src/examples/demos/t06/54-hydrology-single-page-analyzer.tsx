import {CountAggregatorWizard} from "@mapsight/count-aggregator-ui";

import {CityShell} from "./city-shell.tsx";

export default function OkerGauges() {
	return (
		<CityShell
			className="bg-white p-4"
			theme={{chartColors: ["#0369a1", "#0f766e"]}}
			configure={({apps}) => {
				const level = apps.waterLevelSurface!;
				level.uiVariant = "single-page";
				level.defaultResolution = "hourly";
				level.defaultChartMetrics = ["min", "mean", "max"];
				level.comparisonTooltip = "compact";
			}}
		>
			<h2 className="mb-3 rounded-md bg-sky-50 px-4 py-3 font-semibold text-sky-950">
				Oker river levels · North and South gauges
			</h2>
			<CountAggregatorWizard
				appId="waterLevelSurface"
				initialSelectedStationIds={[401, 402]}
			/>
		</CityShell>
	);
}
