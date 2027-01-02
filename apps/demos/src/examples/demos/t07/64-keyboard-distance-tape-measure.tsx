import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import MeasureDistanceButton from "@mapsight/ui/components/map-overlay/measure-distance-button";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import createMeasureDistancePlugin from "@mapsight/ui/plugins/common/measure-distance";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

// Passive landmarks leave the pointer free to place vertices directly on them.
const bends = fc([
	pt("start", 10.5256, 52.2572, {
		mapsightIconId: "fa-flag-checkered/#0f766e",
	}),
	pt("promenade", 10.5338, 52.2618, {
		mapsightIconId: "fa-person-biking/#0284c7",
	}),
	pt("meadow", 10.5356, 52.2688, {mapsightIconId: "fa-shoe-prints/#2563eb"}),
	pt("garden", 10.5284, 52.2731, {mapsightIconId: "fa-bridge-water/#0369a1"}),
	pt("weir", 10.5179, 52.2698, {mapsightIconId: "fa-bridge-water/#0369a1"}),
	pt("canal", 10.5162, 52.2616, {mapsightIconId: "fa-person-biking/#0284c7"}),
]);

const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), bends: features("bends", true)},
		bsView(14, 11, 18, [10.526, 52.2655]),
	),
	...config.features({bends: plain(bends)}),
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: [
		...createMapPlugins(),
		[
			"measureDistance",
			createMeasureDistancePlugin({keyboardDrawing: true}),
		],
	],
	components: {MapOverlayTopLeft: () => <MeasureDistanceButton />},
	uiState: {
		view: "desktop",
		searchInMap: false,
		pageTitle: {show: false},
		map: {show: true},
	},
};

export default function KeyboardDistanceTapeMeasureDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-sky-50 px-4 py-3 text-sm text-sky-950">
				<strong>Open Measure distance at top left</strong>
				<span>Focus the map</span>
				<span>
					<kbd>← ↑ ↓ →</kbd> pan
				</span>
				<span>
					<kbd>Space</kbd> add point
				</span>
				<span>
					<kbd>Backspace</kbd> undo
				</span>
				<span>
					<kbd>Enter</kbd> finish
				</span>
			</div>
			<App />
		</Instance>
	);
}
