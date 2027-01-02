import "./panel.css";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {FeaturePlaceActions} from "@mapsight/ui/components/place-actions";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import createShareLinkPlugin from "@mapsight/ui/plugins/browser/share-position-link";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const trailheads = fc([
	pt("south", 10.5248, 52.2554, {
		name: "Bürgerpark footbridge",
		mapsightIconId: "fa-bridge-water/#0f766e",
	}),
	pt("east", 10.5382, 52.2689, {
		name: "Ranger gate",
		mapsightIconId: "fa-tree/#15803d",
	}),
	pt("west", 10.5112, 52.2611, {
		name: "Ringgleis trailhead",
		mapsightIconId: "fa-person-walking/#b45309",
	}),
]);

const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), trails: features("trails", true)},
		bsView(14, 11, 18, [10.525, 52.262]),
	),
	...config.features({trails: plain(trailheads)}),
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: [
		...createMapPlugins(),
		// App includes MapPointContextMenu. Give its pin a layer and support incoming marker links.
		[
			"shareLink",
			createShareLinkPlugin({
				enableDrawing: false,
				markerStyle: "features",
			}),
		],
	],
	components: {FeaturePlaceActions},
	uiState: {
		view: "desktop",
		searchInMap: false,
		pageTitle: {show: false},
		map: {show: true},
	},
};

export default function ContextMenuPinDropperDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<p className="bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
				<strong>Choose a trail meeting point.</strong> Right-click,
				long-press or focus the map and press{" "}
				<kbd className="rounded border border-emerald-200 bg-white px-1">
					Shift+F10
				</kbd>
				. Mark a spot or copy its coordinates.
			</p>
			<div className="t07-places">
				<App />
			</div>
		</Instance>
	);
}
