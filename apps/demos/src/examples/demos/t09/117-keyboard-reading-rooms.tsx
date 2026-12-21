import {useSelector} from "react-redux";

import FeatureList from "@mapsight/ui/components/feature-list";
import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "../t10/embed-options.ts";

const rooms = fc([
	pt("A", 10.522, 52.271, {
		name: "Archive",
		description: "Four seats free. Magnifiers at the front desk.",
		mapsightIconId: "A/#4338ca",
	}),
	pt("B", 10.531, 52.269, {
		name: "Book loft",
		description: "One seat free. Lift access from the lobby.",
		mapsightIconId: "B/#4338ca",
	}),
	pt("C", 10.525, 52.266, {
		name: "Courtyard",
		description: "Six seats free. Two height-adjustable desks.",
		mapsightIconId: "C/#4338ca",
	}),
]);
const config = {
	...map(
		{osm: baseOsmLayer(), rooms: interactiveFeatures("rooms", true)},
		bsView(15),
	),
	...features({rooms: plain(rooms)}),
	...featureList("rooms", true),
};
const options: CreateOptions = {
	...embedOptions,
	uiState: {list: {selectionBehavior: {mobile: null}, deselectOnClick: true}},
};

function RoomStatus() {
	const room = useSelector(selectedFeatureSelector);
	return (
		<header className="space-y-3 rounded-lg bg-indigo-950 p-4 text-white">
			<h2 className="text-xl font-semibold">Reading rooms</h2>
			<p role="status" aria-atomic="true" className="min-h-20">
				{room ? (
					<>
						<strong className="block text-indigo-200">
							{room.properties.name}
						</strong>
						{room.properties.description}
					</>
				) : (
					"Select a room on the map or in the list for seating and access details."
				)}
			</p>
		</header>
	);
}

export default function KeyboardReadingRooms() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<div className="grid h-full md:grid-cols-[20rem_1fr]">
				<div className="p-3 [&_button:focus]:outline-2 [&_button:focus]:outline-offset-2 [&_button:focus]:outline-indigo-600">
					<FeatureList
						headerAs={RoomStatus}
						enableKeyboardControl
						sort={false}
					/>
				</div>
				<MapFrame
					className="min-h-72 flex-1"
					mapTitle="Reading rooms"
				/>
			</div>
		</Instance>
	);
}
