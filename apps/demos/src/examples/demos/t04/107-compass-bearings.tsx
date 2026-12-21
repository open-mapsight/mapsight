import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as vectorLayer} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {BS_LON_LAT, baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {VectorMap, initialZoom} from "./vector-map.tsx";

const fleet = fc([
	pt("red", ...BS_LON_LAT, {heading: 45, color: "#be123c"}),
	pt("west", 10.521, 52.2715, {heading: 90, color: "#075985"}),
	pt("east", 10.5326, 52.2663, {heading: 315, color: "#075985"}),
]);
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			fleet: vectorLayer("fleet", true, false, {}, "bearings"),
		},
		bsView(initialZoom(15)),
	),
	...features({fleet: plain(fleet)}),
};

function HeadingControl() {
	const {updateFeatureProperty} = useFeatureSourceActions<{heading: number}>(
		"fleet",
	);
	function turn(heading: number) {
		updateFeatureProperty("red", "heading", heading);
	}
	return (
		<label className="flex items-center gap-3 bg-rose-50 px-4 py-3 text-[14px] font-medium text-rose-950">
			Red helicopter heading
			<input
				type="range"
				min={0}
				max={355}
				step={5}
				defaultValue={45}
				className="min-w-0 accent-rose-700"
				onChange={(event) => turn(event.currentTarget.valueAsNumber)}
			/>
		</label>
	);
}

export default function CompassBearings() {
	return (
		<VectorMap config={config}>
			<HeadingControl />
		</VectorMap>
	);
}
