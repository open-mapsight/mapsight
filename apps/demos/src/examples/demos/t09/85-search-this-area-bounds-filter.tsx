import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import {type Extent, containsCoordinate} from "ol/extent";
import {transformExtent} from "ol/proj";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {featureList, features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {plain, withFilter} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useMapSelector from "@mapsight/ui/hooks/useMapSelector";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import {FilterController} from "@mapsight/core/lib/filter/controller";
import type {FilterFunction} from "@mapsight/core/lib/filter/types";
import {viewExtentSelector} from "@mapsight/core/lib/map/selectors";
import type {State} from "@mapsight/core/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function stay(name: string, lon: number, lat: number, price: number) {
	const rate = `€${price} per night`;
	return pt(name, lon, lat, {
		name,
		mapsightIconId: "H/#4338ca",
		listInformation: rate,
		description: rate,
	});
}

const stays = fc([
	stay("Timber loft", 10.525, 52.268, 118),
	stay("Courtyard studio", 10.531, 52.271, 96),
	stay("Lake cottage", 10.548, 52.278, 142),
	stay("Westring flat", 10.495, 52.274, 84),
	stay("Garden suite", 10.518, 52.252, 129),
	stay("East rooftop", 10.556, 52.261, 154),
	stay("Marina apartment", 10.503, 52.257, 108),
	stay("Canal house", 10.533, 52.286, 135),
]);

const area = {options: {bounds: null as Extent | null}};
const inArea: FilterFunction = (items, state) => {
	const {bounds} = (state as typeof area).options;
	if (!bounds) return items;
	return items.filter(
		({geometry}) =>
			geometry?.type === "Point" &&
			containsCoordinate(bounds, geometry.coordinates),
	);
};

const config = {
	...map(
		{osm: baseOsmLayer(), stays: interactiveFeatures("stays", true)},
		bsView(14),
	),
	...features({stays: withFilter(plain(stays), "area")}),
	...featureList("stays", true),
	area,
};
const selectStays = createFilteredFeatureSourceSelector(
	FEATURE_SOURCES,
	"stays",
);

function SearchArea() {
	const dispatch = useDispatch();
	const extent = useMapSelector(viewExtentSelector);
	const active = useSelector(
		(s: State) => (s.area as typeof area).options.bounds,
	);
	const count = useSelector(selectStays)?.data?.features?.length ?? 0;

	function search() {
		if (!extent) return;
		// Freeze the current map bounds in the same coordinates as the GeoJSON.
		const bounds = transformExtent(extent, "EPSG:3857", "EPSG:4326");
		dispatch(mergeFilterOptions("area", {bounds}));
	}

	return (
		<div className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white p-2 text-sm font-semibold whitespace-nowrap shadow-lg">
			<button
				type="button"
				disabled={!extent}
				onClick={search}
				className="rounded-full bg-indigo-700! px-3! py-2! text-white!"
			>
				Search this area
			</button>
			<output>
				{count} of {stays.features.length} stays
			</output>
			<button
				type="button"
				disabled={!active}
				className="py-2! pr-2! text-indigo-800! underline disabled:opacity-40"
				onClick={() =>
					dispatch(mergeFilterOptions("area", {bounds: null}))
				}
			>
				Reset
			</button>
		</div>
	);
}

export default function SearchThisAreaDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: [
			...createDefaultPlugins(),
			[
				"area",
				{
					// A controller can only bind to one store. Create it for each instance.
					afterInit({controllers}) {
						if (!controllers) return;
						controllers.area = new FilterController("area", inArea);
					},
				},
			],
		],
		components: {
			MapOverlayTopRight: () => null,
			MapOverlayStart: SearchArea,
		},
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
			<div className="md:[&_.ms3-map-wrapper]:min-h-[340px]!">
				<App />
			</div>
		</Instance>
	);
}
