import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import PointInputControls from "@mapsight/ui/components/point-input";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {
	addFeature,
	removeAllFeatures,
} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const pins = createFilteredFeatureSourceSelector("featureSources", "pins");
const config = {
	...map(
		{osm: baseOsmLayer(), pins: interactiveFeatures("pins", true)},
		bsView(15),
	),
	...features({
		pins: plain(
			fc([
				pt("tree", 10.522, 52.269, {
					name: "Shade tree by the canal",
					mapsightIconId: "parkanlage",
				}),
				pt("rack", 10.531, 52.267, {
					name: "Market bike rack",
					mapsightIconId: "bike",
				}),
			]),
		),
	}),
	...featureList("pins", true),
};
const createOptions = () => ({
	...editorOptions({
		displayStyle: "pointInput",
		draw: {active: true, type: "Point", replacePrevious: true},
	}),
	components: {
		MapOverlayTopRight: () => (
			<PointInputControls featureSourceId={sourceId} />
		),
	},
	uiState: {searchInMap: false, map: {show: true}, list: {show: true}},
});

function Pinboard() {
	const dispatch = useDispatch();
	const draft = useSelector(sketch)?.data?.features?.[0];
	const count = useSelector(pins)?.data?.features?.length ?? 0;
	function propose(name: string, mapsightIconId: string) {
		if (!draft) return;
		dispatch(
			addFeature("featureSources", "pins", {
				...draft,
				id: `proposal-${count}`,
				properties: {
					name,
					mapsightIconId,
					listInformation: "New proposal",
				},
			}),
		);
		dispatch(removeAllFeatures("featureSources", sourceId));
	}
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<span>
				{draft
					? "Add this location to the list"
					: "Choose a location on the map"}
			</span>
			<button
				className="rounded bg-green-800 px-3 py-1 text-white disabled:opacity-50"
				disabled={!draft}
				onClick={() => propose("Street tree", "parkanlage/#15803d")}
			>
				Plant a tree
			</button>
			<button
				className="rounded bg-blue-800 px-3 py-1 text-white disabled:opacity-50"
				disabled={!draft}
				onClick={() => propose("Bike rack", "bike/#1d4ed8")}
			>
				Add a rack
			</button>
			<output className="ml-auto font-semibold">
				{count} sites in the list
			</output>
		</div>
	);
}

export default function NeighborhoodProposals() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Pinboard />
			<App />
		</Instance>
	);
}
