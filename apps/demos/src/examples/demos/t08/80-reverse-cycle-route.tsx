import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {updateFeatureGeometry} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";

import {baseOsmLayer, bsView, fc, line, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const outbound: [number, number][] = [
	[10.515, 52.266],
	[10.519, 52.267],
	[10.522, 52.269],
	[10.527, 52.269],
	[10.531, 52.272],
	[10.537, 52.272],
];
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			ride: layer("ride", true, false, {}, "bikeway"),
			ends: layer("ends", true),
		},
		bsView(14),
	),
	...features({
		ride: plain(fc([line("ride", outbound, {})])),
		ends: plain(
			fc([
				pt("west", ...outbound[0]!, {mapsightIconId: "A/#155e75"}),
				pt("east", ...outbound.at(-1)!, {mapsightIconId: "B/#9f1239"}),
			]),
		),
	}),
};
const createOptions = () => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: createDefaultPlugins(),
	uiState: {searchInMap: false, map: {show: true}},
});
const route = createFilteredFeatureSourceSelector("featureSources", "ride");

function Direction() {
	const dispatch = useDispatch();
	const path = useSelector(route)?.data?.features?.[0]?.geometry;
	if (path?.type !== "LineString") return null;
	const fromWest = path.coordinates[0]?.[0] === outbound[0]![0];
	const reverse = () =>
		dispatch(
			updateFeatureGeometry("featureSources", "ride", "ride", {
				...path,
				coordinates: path.coordinates.toReversed(),
			}),
		);
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<output className="font-semibold">
				{fromWest ? "A → B" : "B → A"}
			</output>
			<button className="rounded border px-3 py-1" onClick={reverse}>
				Reverse direction
			</button>
		</div>
	);
}

export default function CycleRoute() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Direction />
			<App />
		</Instance>
	);
}
