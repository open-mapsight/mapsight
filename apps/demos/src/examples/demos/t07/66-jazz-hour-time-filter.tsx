import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import * as config from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {
	TIME_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import {features} from "@mapsight/ui/config/map/layers";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const lineup = [
	["A", "Brass & Honey", 10.522, 52.266, "17:45", "19:15", "#be123c"],
	["B", "Blue Room Trio", 10.53, 52.271, "18:00", "18:50", "#1d4ed8"],
	["C", "Paprika Swing", 10.535, 52.265, "18:40", "20:30", "#c2410c"],
	["D", "Mint Quartet", 10.515, 52.269, "19:00", "21:45", "#047857"],
	["E", "Violet Hours", 10.526, 52.262, "20:45", "22:15", "#6d28d9"],
] as const;

const stamp = (time: string) => `2027-06-19T${time}:00+02:00`;
const at = (time: string) => ({fromDate: stamp(time), toDate: stamp(time)});
const sets = fc(
	lineup.map(([id, name, lon, lat, start, end, color]) =>
		pt(
			id,
			lon,
			lat,
			{name, markerCaption: name, mapsightIconId: `${id}/${color}`},
			{start: stamp(start), end: stamp(end)},
		),
	),
);

const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), sets: features("sets", true)},
		bsView(15, 11, 18, [10.525, 52.267]),
	),
	...config.features({sets: withFilter(plain(sets), TIME_FILTER)}),
	[TIME_FILTER]: {options: at("19:00")},
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: createMapPlugins(),
	uiState: {
		view: "desktop",
		map: {show: true},
		searchInMap: false,
		pageTitle: {show: false},
	},
};

const playing = createFilteredFeatureSourceSelector(FEATURE_SOURCES, "sets");

function SetTimes() {
	const dispatch = useDispatch();
	const time = useSelector(
		(state: typeof baseMapsightConfig) =>
			state[TIME_FILTER].options.fromDate,
	);
	const acts = useSelector(playing)?.data?.features;
	return (
		<div className="flex flex-wrap items-center gap-2 bg-indigo-950 px-4 py-3 text-sm text-white">
			<strong className="mr-2">Jazz night · 19 June</strong>
			{["18:00", "19:00", "20:00", "21:00", "22:00"].map((slot) => (
				<button
					key={slot}
					type="button"
					aria-pressed={time === stamp(slot)}
					className="rounded-full bg-indigo-900 px-3 py-1.5 font-bold tabular-nums aria-pressed:bg-amber-300 aria-pressed:text-indigo-950"
					onClick={() =>
						dispatch(mergeFilterOptions(TIME_FILTER, at(slot)))
					}
				>
					{slot}
				</button>
			))}
			<output className="ml-auto text-indigo-100">
				{acts
					?.map(({id, properties}) => `${id} · ${properties.name}`)
					.join("   /   ")}
			</output>
		</div>
	);
}

export default function JazzHourDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<SetTimes />
			<App />
		</Instance>
	);
}
