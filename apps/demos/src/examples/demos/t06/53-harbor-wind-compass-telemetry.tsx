import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";

import {bsView, pt} from "../../shared/geo.ts";
import {metric, stationMap, useStationOptions} from "./station-map.ts";

function mast(
	name: string,
	lon: number,
	lat: number,
	icon: string,
	[direction, speed, gust]: [number, number, number],
) {
	return pt(String(direction), lon, lat, {
		name,
		mapsightIconId: icon,
		markerCaption: name,
		description: [
			metric("weatherWindDirection", direction, "Wind direction", icon),
			metric(
				"weatherWindSpeed",
				speed,
				"Sustained wind",
				"fa-cloud-sun/#0284c7",
			),
			metric(
				"weatherWindSpeedMax",
				gust,
				"Peak gusts",
				"fa-bolt/#b45309",
			),
		].join(""),
	});
}

const {mapProps, firstId} = stationMap(
	[
		mast(
			"Harbor Pier",
			10.512,
			52.299,
			"fa-tower-broadcast/#0369a1",
			[301, 302, 303],
		),
		mast(
			"Oker Bridge",
			10.525,
			52.275,
			"fa-bridge-water/#0f766e",
			[304, 305, 306],
		),
	],
	bsView(13, 10, 18, [10.519, 52.287]),
);

export default function WindMasts() {
	const options = useStationOptions(firstId);
	return (
		<Instance {...mapProps} createOptions={options}>
			<App />
		</Instance>
	);
}
