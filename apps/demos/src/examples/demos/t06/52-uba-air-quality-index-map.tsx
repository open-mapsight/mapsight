import {
	AIR_QUALITY_INDEX_BANDS,
	type AirQualityIndexBandId,
	airQualityIndexBandColor,
	airQualityIndexBandLabel,
} from "@mapsight/count-aggregator-api";
import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";

import {bsView, pt} from "../../shared/geo.ts";
import {metric, stationMap, useStationOptions} from "./station-map.ts";

function station(
	name: string,
	lon: number,
	lat: number,
	band: AirQualityIndexBandId,
	[index, no2, pm10]: [number, number, number],
) {
	const icon = `fa-leaf-heart/${airQualityIndexBandColor(band)}`;
	const label = `LQI ${band} · ${airQualityIndexBandLabel(band, "en")}`;
	return pt(String(index), lon, lat, {
		name,
		mapsightIconId: icon,
		markerCaption: label,
		listInformation: label,
		description: [
			metric("airQualityIndex", index, "Air quality index", icon),
			metric(
				"airQualityNO2",
				no2,
				"Nitrogen dioxide · NO₂",
				"fa-cloud-sun/#0369a1",
			),
			metric(
				"airQualityPM10",
				pm10,
				"Particulate matter · PM10",
				"fa-cloud-rain/#475569",
			),
		].join(""),
	});
}

const {mapProps, firstId} = stationMap(
	[
		station("Alte Waage", 10.5174, 52.2665, 2, [71, 72, 73]),
		station("Ring West", 10.5062, 52.2678, 3, [74, 75, 76]),
	],
	bsView(15, 10, 18, [10.512, 52.267]),
);

export default function AirQualityMap() {
	const options = useStationOptions(firstId);
	return (
		<>
			<div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 text-sm">
				<strong>UBA air quality index</strong>
				{AIR_QUALITY_INDEX_BANDS.map((band) => (
					<span
						key={band.id}
						className="inline-flex items-center gap-1.5"
					>
						<span
							className="h-3 w-3 rounded-full ring-1 ring-black/10"
							style={{backgroundColor: band.color}}
						/>
						{band.id} · {band.labelEn}
					</span>
				))}
			</div>
			<Instance {...mapProps} createOptions={options}>
				<App />
			</Instance>
		</>
	);
}
