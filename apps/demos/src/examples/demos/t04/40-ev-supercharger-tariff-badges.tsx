import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const hubs = [
	{name: "Castle", lon: 10.527, lat: 52.269, kW: 350, off: 49, peak: 69},
	{name: "Station", lon: 10.539, lat: 52.26, kW: 350, off: 47, peak: 67},
	{name: "Campus", lon: 10.529, lat: 52.276, kW: 150, off: 44, peak: 62},
	{name: "West", lon: 10.512, lat: 52.271, kW: 150, off: 42, peak: 59},
	{name: "Park", lon: 10.518, lat: 52.262, kW: 22, off: 39, peak: 52},
	{name: "East", lon: 10.543, lat: 52.272, kW: 22, off: 39, peak: 54},
];

const data = fc(
	hubs.map(({name, lon, lat, kW, off}) =>
		pt(name, lon, lat, {name, powerKw: kW, priceCents: off}),
	),
);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			evHubs: vectorLayer("evHubs", true, false, {}, "evHubs"),
		},
		bsView(initialZoom(14), 13, 17),
	),
	...features({evHubs: plain(data)}),
};

function TariffSwitch() {
	const {updateFeatureProperty} = useFeatureSourceActions<{
		priceCents: number;
	}>("evHubs");
	function switchPrices(peak: boolean) {
		for (const hub of hubs) {
			const price = peak ? hub.peak : hub.off;
			updateFeatureProperty(hub.name, "priceCents", price);
		}
	}

	return (
		<label className="flex items-center gap-2 bg-violet-50 px-4 py-3 text-[14px] font-medium text-violet-950">
			<input
				type="checkbox"
				className="accent-violet-700"
				onChange={(event) => switchPrices(event.currentTarget.checked)}
			/>
			Show peak rates
		</label>
	);
}

export default function ChargingTariffs() {
	return (
		<VectorMap config={config}>
			<TariffSwitch />
		</VectorMap>
	);
}
