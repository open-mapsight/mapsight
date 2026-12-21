import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import {setListVisible, setMapVisible} from "@mapsight/ui/store/actions";
import {
	mapVisible,
	selectedFeatureSelector,
} from "@mapsight/ui/store/selectors";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const gardens = [
	[
		"Thyme steps",
		10.523,
		52.269,
		"Rub a leaf between your fingers for a hint of lemon.",
		"#047857",
	],
	[
		"Sunflower yard",
		10.53,
		52.268,
		"Stand beside the tallest stem to measure your height.",
		"#b45309",
	],
	[
		"Indigo beds",
		10.527,
		52.263,
		"Look for dyed linen drying along the fence.",
		"#4338ca",
	],
	[
		"Rose arch",
		10.519,
		52.265,
		"A sheltered bench beneath climbing roses.",
		"#be123c",
	],
	[
		"Mint terrace",
		10.534,
		52.265,
		"Spot the different leaf shapes of five mint varieties.",
		"#0f766e",
	],
] as const;

const plots = fc(
	gardens.map(([name, lon, lat, description, color]) =>
		pt(name, lon, lat, {
			name,
			description,
			markerCaption: name,
			mapsightIconId: `fa-seedling/${color}`,
		}),
	),
);

const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), plots: interactiveFeatures("plots", true)},
		bsView(15, 12, 18, [10.526, 52.266]),
	),
	...config.features({plots: plain(plots)}),
	...config.featureList("plots", true),
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: createMapPlugins(),
	uiState: {
		view: "mobile",
		embeddedMap: true,
		searchInMap: false,
		pageTitle: {show: false},
		map: {show: false},
		list: {
			show: true,
			detailsInList: true,
			sortControl: false,
			filterControl: false,
			selectionBehavior: {mobile: null},
		},
	},
};

function PocketGuide() {
	const dispatch = useDispatch();
	const showMap = useSelector(mapVisible);
	const selection = useSelector(selectedFeatureSelector);
	function flip() {
		dispatch(setListVisible(showMap));
		dispatch(setMapVisible(!showMap));
	}
	return (
		<div className="pocket-guide mx-auto w-full max-w-md overflow-hidden rounded-xl border border-emerald-200 shadow-lg">
			<div className="flex items-center justify-between gap-2 bg-emerald-950 p-4 text-white">
				<div>
					<strong className="text-sm tracking-widest text-emerald-200 uppercase">
						Pocket gardens
					</strong>
					<p aria-live="polite">
						{selection?.properties.name ?? "Pick a garden"}
					</p>
				</div>
				<button
					type="button"
					className="rounded-full bg-lime-200 px-4 py-2 font-bold text-emerald-950"
					onClick={flip}
				>
					{showMap ? "View list" : "View map"}
				</button>
			</div>
			<App />
		</div>
	);
}

export default function PocketGardenGuideDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<style>{`.pocket-guide .ms3-wrapper {min-height: 0}
				.pocket-guide .ms3-map-wrapper {height: 440px; max-height: none}
				.pocket-guide .ms3-list__item--selected {background: #ecfdf5}`}</style>
			<PocketGuide />
		</Instance>
	);
}
