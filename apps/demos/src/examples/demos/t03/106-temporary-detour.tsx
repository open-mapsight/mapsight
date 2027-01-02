import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {baseOsmLayer, bsView, fc, line, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const west: [number, number] = [10.5218, 52.267];
const east: [number, number] = [10.5318, 52.267];
const routes = fc([
	line("queue", [west, east], {name: "Queue", mapsightIconId: "stau"}),
	line("bypass", [west, [10.523, 52.271], [10.5306, 52.271], east], {
		name: "Bypass",
		mapsightIconId: "umleitung",
		isTemporaryRestriction: true,
	}),
	pt("turn", ...west, {name: "Detour", mapsightIconId: "umleitung/#facc15"}),
	pt("delay", 10.5268, 52.267, {name: "Queue", mapsightIconId: "stau/#fff"}),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), roads: vectorLayer("roads", true)},
		bsView(15),
	),
	...features({roads: plain(routes)}),
};

function DetourSwitch() {
	const {updateFeatureProperty} = useFeatureSourceActions<{
		isTemporaryRestriction: boolean;
	}>("roads");
	function toggle(temporary: boolean) {
		updateFeatureProperty("bypass", "isTemporaryRestriction", temporary);
	}

	return (
		<label className="flex items-center gap-2">
			<input
				type="checkbox"
				defaultChecked
				onChange={(event) => toggle(event.currentTarget.checked)}
			/>
			Temporary detour
		</label>
	);
}

export default function TemporaryDetour() {
	return (
		<IconMap config={config}>
			<DetourSwitch />
			<span className="border-l-4 border-red-600 pl-2">Queue</span>
			<span className="border-l-4 border-sky-500 pl-2">Detour</span>
		</IconMap>
	);
}
