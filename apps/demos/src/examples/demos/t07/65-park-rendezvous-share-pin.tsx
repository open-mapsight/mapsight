import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import SharePositionLinkButton from "@mapsight/ui/components/map-overlay/share-position-link-button";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import {
	DEFAULT_MARKED_POINT_PLUGIN,
	createMarkedPointFeature,
	markedPointCollection,
	markedPointSourceId,
} from "@mapsight/ui/plugins/browser/marked-point";
import createShareLinkPlugin from "@mapsight/ui/plugins/browser/share-position-link";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const spots = fc([
	pt("oak", 10.5246, 52.2562, {
		markerCaption: "Picnic oak",
		mapsightIconId: "fa-tree/#15803d",
	}),
	pt("dock", 10.5228, 52.2544, {
		markerCaption: "Canoe jetty",
		mapsightIconId: "fa-water/#0284c7",
	}),
	pt("stage", 10.5279, 52.2555, {
		markerCaption: "Bandstand",
		mapsightIconId: "fa-umbrella/#7c3aed",
	}),
	pt("kiosk", 10.5262, 52.2584, {
		markerCaption: "Ice cream",
		mapsightIconId: "fa-cafe/#b45309",
	}),
]);

const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), spots: features("spots", true)},
		bsView(16, 12, 19, [10.5255, 52.256]),
	),
	...config.features({
		spots: plain(spots),
		// Start at the picnic oak. An incoming #lm link replaces this marker.
		[markedPointSourceId(DEFAULT_MARKED_POINT_PLUGIN)]: plain(
			markedPointCollection(
				createMarkedPointFeature(10.5246, 52.2562, {name: "Meet here"}),
			),
		),
	}),
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: [
		...createMapPlugins(),
		[
			"shareLink",
			createShareLinkPlugin({
				keyboardDrawing: true,
				markerZoom: 16,
				markerName: "Meet here",
				markerStyle: "features",
			}),
		],
	],
	components: {MapOverlayTopLeft: () => <SharePositionLinkButton />},
	uiState: {
		view: "desktop",
		searchInMap: false,
		pageTitle: {show: false},
		map: {show: true},
	},
};

export default function ParkRendezvousSharePinDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<p className="bg-teal-50 px-4 py-3 text-sm text-teal-950">
				<strong>Meet in Bürgerpark.</strong> Open the share tool at top
				left. Click to move the pin from the picnic oak, then copy the
				link.
			</p>
			<App />
		</Instance>
	);
}
