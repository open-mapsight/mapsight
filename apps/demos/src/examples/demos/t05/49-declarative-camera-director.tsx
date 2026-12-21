import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {baseOsmLayer, bsView, fc, line} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";

const trails = [
	line(
		"Oker",
		[
			[10.506, 52.257],
			[10.511, 52.263],
			[10.514, 52.271],
			[10.519, 52.276],
		],
		{name: "Oker river walk"},
	),
	line(
		"Lakes",
		[
			[10.562, 52.265],
			[10.573, 52.268],
			[10.583, 52.272],
			[10.578, 52.263],
		],
		{name: "Riddagshausen lakes"},
	),
	line(
		"Prinzpark",
		[
			[10.545, 52.268],
			[10.555, 52.272],
			[10.558, 52.264],
			[10.547, 52.263],
			[10.545, 52.268],
		],
		{name: "Prinzpark loop"},
	),
	line(
		"Westpark",
		[
			[10.471, 52.256],
			[10.483, 52.261],
			[10.494, 52.258],
			[10.488, 52.251],
		],
		{name: "Westpark greenway"},
	),
];

const inset = 54;
const fit = {padding: [inset, inset, inset, inset], maxZoom: 16, duration: 400};

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			trails: interactiveFeatures("trails", true, {}, "trails", {
				fitFeaturesInViewSelections: ["select"],
				fitFeaturesInViewOptions: {...fit, skipIfInView: false},
				keepFeaturesInViewSelections: ["select"],
				keepFeaturesInViewOptions: {...fit, keepZoom: true},
			}),
		},
		bsView(12),
	),
	...features({trails: plain(fc(trails))}),
};
const options = {
	lang: "en",
	plugins: createDefaultPlugins(),
	uiState: {map: {show: true}},
};

function TrailPicker() {
	const {fitLayer} = useMapActions();
	const {selectedId: selected, select, clear} = useFeatureSelection();

	function overview() {
		clear();
		fitLayer("trails", fit);
	}

	return (
		<MapPanel padding={inset}>
			<button
				type="button"
				className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-white"
				onClick={overview}
			>
				All trails
			</button>
			{trails.map(({id}) => (
				<button
					key={id}
					type="button"
					aria-pressed={id === selected}
					className="rounded-md border border-slate-300 px-3 py-1.5 font-medium aria-pressed:border-emerald-800 aria-pressed:bg-emerald-800 aria-pressed:text-white"
					onClick={() => select(id)}
				>
					{id}
				</button>
			))}
			<span className="ml-auto text-slate-600">
				Pick a trail to fit it inside the dashed frame.
			</span>
		</MapPanel>
	);
}

export default function DeclarativeCameraDirectorDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<TrailPicker />
		</Instance>
	);
}
