import {useState} from "react";
import {useDispatch} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import type {FeaturePlaceActionsProps} from "@mapsight/ui/components/place-actions";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {updateFeature} from "@mapsight/core/lib/feature-sources/actions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function inspection(done: boolean) {
	return {
		done,
		mapsightIconId: done ? "bike/#15803d" : "bike/#b45309",
		listInformation: done ? "Checked" : "Needs inspection",
	};
}

const racks = fc([
	pt("north", 10.525, 52.272, {name: "North entrance", ...inspection(false)}),
	pt("east", 10.532, 52.268, {name: "Museum courtyard", ...inspection(true)}),
	pt("west", 10.519, 52.267, {name: "Riverside steps", ...inspection(false)}),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), racks: interactiveFeatures("racks", true)},
		bsView(15),
	),
	...features({racks: plain(racks)}),
	...featureList("racks", true),
};

function CheckRack({feature}: FeaturePlaceActionsProps) {
	const dispatch = useDispatch();
	const done = feature.properties.done === true;
	function toggle() {
		dispatch(
			updateFeature("featureSources", "racks", feature.id, {
				...feature,
				properties: {...feature.properties, ...inspection(!done)},
			}),
		);
	}
	return (
		<button
			className="rounded bg-slate-800 px-3 py-2 text-sm text-white"
			onClick={toggle}
		>
			{done ? "Reopen inspection" : "Mark as checked"}
		</button>
	);
}

const createOptions = (): CreateOptions => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: createDefaultPlugins(),
	components: {FeaturePlaceActions: CheckRack},
	uiState: {
		searchInMap: false,
		map: {show: true},
		list: {show: true, showVaryingListInfoOnly: false},
	},
});

export default function RackInspections() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<App />
		</Instance>
	);
}
