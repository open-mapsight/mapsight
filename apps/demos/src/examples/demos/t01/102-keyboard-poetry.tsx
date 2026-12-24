import {
	APP_EVENT_FOCUS_FEATURE_LIST,
	APP_EVENT_SCROLL_TO_FEATURE_LIST,
	useAppChannelDispatchEvent,
} from "@mapsight/ui/app-channel";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const poems = fc([
	pt("rain", 10.522, 52.27, {
		name: "Rain on slate",
		mapsightIconId: "1/#0369a1",
		description: "A rooftop drums the city wide awake.",
	}),
	pt("sun", 10.525, 52.266, {
		name: "Sundial",
		mapsightIconId: "2/#c2410c",
		description: "The tower draws a hand across the square.",
	}),
	pt("dusk", 10.531, 52.268, {
		name: "Dusk",
		mapsightIconId: "3/#7e22ce",
		description: "One window after another catches fire.",
	}),
]);
const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), poems: placesLayer("poems", "Poetry trail")},
		bsView(15),
	),
	...config.features({poems: plain(poems)}),
	...config.featureList("poems", true),
};

function ReadingGuide() {
	const send = useAppChannelDispatchEvent();
	function focusList() {
		send(new Event(APP_EVENT_SCROLL_TO_FEATURE_LIST));
		send(new Event(APP_EVENT_FOCUS_FEATURE_LIST));
	}
	return (
		<div className="flex flex-wrap items-center gap-3 bg-blue-50 p-3 text-sm text-blue-950">
			<button
				type="button"
				className="rounded bg-blue-800 px-3 py-2 text-white"
				onClick={focusList}
			>
				Focus poem list
			</button>
			<span>Use ↑ or ↓ to browse, then Enter to read a line.</span>
		</div>
	);
}

export default function PoetryTrail() {
	return (
		<PlacesMap
			config={baseConfig}
			options={{uiState: {skipLinks: true, list: {detailsInList: true}}}}
		>
			<ReadingGuide />
		</PlacesMap>
	);
}
