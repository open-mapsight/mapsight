import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {plain, withFilter} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import {FilterController} from "@mapsight/core/lib/filter/controller";
import type {FilterFunction} from "@mapsight/core/lib/filter/types";
import type {State} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function charger(
	name: string,
	lon: number,
	lat: number,
	kw: number,
	allDay: boolean,
	stepFree: boolean,
) {
	const label = [
		`${kw} kW`,
		allDay ? "24/7" : "06–22",
		stepFree ? "Step-free" : "Steps",
	].join(" · ");
	return pt(name, lon, lat, {
		name,
		kw,
		allDay,
		stepFree,
		listInformation: label,
		description: label,
		mapsightIconId:
			kw >= 150 ? "charging-station/#0f766e" : "charging-station/#4338ca",
	});
}

const chargers = fc([
	charger("Schloss", 10.526, 52.269, 300, true, true),
	charger("Fleet hub", 10.542, 52.275, 300, true, false),
	charger("Weststadt", 10.509, 52.273, 150, true, true),
	charger("Bürgerpark", 10.534, 52.259, 150, false, true),
	charger("South plaza", 10.516, 52.262, 50, true, true),
	charger("Prinzpark", 10.548, 52.267, 50, false, false),
	charger("Campus", 10.522, 52.278, 22, true, true),
]);

const evFilter = {options: {minKw: 0, allDay: false, stepFree: false}};
const matches: FilterFunction = (items, state) => {
	const {minKw, allDay, stepFree} = (state as typeof evFilter).options;
	return items.filter(
		({properties: p}) =>
			p.kw >= minKw && (!allDay || p.allDay) && (!stepFree || p.stepFree),
	);
};

const config = {
	...map(
		{osm: baseOsmLayer(), chargers: interactiveFeatures("chargers", true)},
		bsView(13),
	),
	...features({chargers: withFilter(plain(chargers), "evFilter")}),
	...featureList("chargers", true),
	evFilter,
};
const selectChargers = createFilteredFeatureSourceSelector(
	FEATURE_SOURCES,
	"chargers",
);

function ChargerFilters() {
	const dispatch = useDispatch();
	const filters = useSelector(
		(s: State) => (s.evFilter as typeof evFilter).options,
	);
	const count = useSelector(selectChargers)?.data?.features?.length ?? 0;
	function update(change: Partial<typeof filters>) {
		dispatch(mergeFilterOptions("evFilter", change));
	}

	return (
		<div className="flex flex-wrap items-center gap-4 bg-slate-950 p-4 text-sm font-semibold text-white">
			<label>
				Minimum power
				<select
					className="ml-2 rounded bg-white px-2 py-1 text-slate-950"
					value={filters.minKw}
					onChange={(e) => update({minKw: Number(e.target.value)})}
				>
					{[0, 50, 150, 300].map((kw) => (
						<option key={kw} value={kw}>
							{kw ? `${kw} kW` : "Any"}
						</option>
					))}
				</select>
			</label>
			<label>
				<input
					type="checkbox"
					checked={filters.allDay}
					onChange={(e) => update({allDay: e.target.checked})}
				/>{" "}
				Open 24/7
			</label>
			<label>
				<input
					type="checkbox"
					checked={filters.stepFree}
					onChange={(e) => update({stepFree: e.target.checked})}
				/>{" "}
				Step-free
			</label>
			<output className="rounded-full bg-teal-200 px-3 py-1 text-teal-950">
				{count} of {chargers.features.length} stations
			</output>
		</div>
	);
}

export default function ChargerFilterDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: [
			...createDefaultPlugins(),
			[
				"evFilter",
				{
					// A controller can only bind to one store. Create it for each instance.
					afterInit({controllers}) {
						if (!controllers) return;
						controllers.evFilter = new FilterController(
							"evFilter",
							matches,
						);
					},
				},
			],
		],
		components: {MapOverlayTopRight: () => null},
		uiState: {
			map: {show: true},
			list: {show: true, filterControl: false, sortControl: false},
			pageTitle: {show: false},
			searchInMap: false,
			viewToggle: {show: false},
		},
	}));

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<ChargerFilters />
			<div className="md:[&_.ms3-map-wrapper]:min-h-[340px]!">
				<App />
			</div>
		</Instance>
	);
}
