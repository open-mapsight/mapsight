import {useState} from "react";

import {toLonLat} from "ol/proj";
import {getDistance} from "ol/sphere";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as featureLayer} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";
import useMapView from "@mapsight/ui/hooks/useMapView";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const crews = [
	{id: "A", name: "Alpha", lon: 10.52, lat: 52.274},
	{id: "B", name: "Bravo", lon: 10.542, lat: 52.266},
	{id: "C", name: "Charlie", lon: 10.51, lat: 52.259},
];
const bases = fc(
	crews.map(({id, name, lon, lat}) =>
		pt(id, lon, lat, {name, mapsightIconId: `${id}/#0f766e`}),
	),
);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			crews: featureLayer("crews", true),
			call: featureLayer("call", true),
		},
		bsView(13),
	),
	...features({
		crews: plain(bases),
		call: plain({type: "FeatureCollection", features: []}),
	}),
};

function DispatchOverlay() {
	const {setData} = useFeatureSourceActions("call");
	const center = useMapView()?.center;
	const [assignment, setAssignment] = useState(
		"Pan the map to position the crosshair.",
	);
	if (!center) return null;
	const target = toLonLat(center);
	const nearest = crews
		.map((crew) => ({
			...crew,
			distance: getDistance([crew.lon, crew.lat], target),
		}))
		.sort((a, b) => a.distance - b.distance)[0]!;

	function assign() {
		const call = pt("call", target[0]!, target[1]!, {
			name: nearest.name,
			mapsightIconId: `${nearest.id}/#be123c`,
		});
		setData(fc([call]));
		setAssignment(
			`${nearest.name} assigned to ${target[1]!.toFixed(4)}°, ${target[0]!.toFixed(4)}°`,
		);
	}

	return (
		<>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute top-1/2 left-1/2 grid size-10 -translate-1/2 place-items-center rounded-full border-2 border-rose-700 font-bold text-rose-800 ring-2 ring-white"
			>
				+
			</span>
			<div className="pointer-events-auto absolute top-3 left-3 rounded-lg bg-slate-950 p-3 text-sm text-white shadow-lg">
				<p className="font-semibold">
					Nearest crew · {nearest.name} ·{" "}
					{(nearest.distance / 1000).toFixed(2)} km
				</p>
				<button
					type="button"
					onClick={assign}
					className="my-2! rounded-md bg-amber-300! px-3! py-2! font-bold text-slate-950!"
				>
					Assign to map center
				</button>
				<p role="status" className="text-slate-200">
					{assignment}
				</p>
			</div>
		</>
	);
}

export default function FieldDispatchDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: createDefaultPlugins(),
		components: {
			MapOverlayTopRight: () => null,
			MapOverlayStart: DispatchOverlay,
		},
		uiState: {
			map: {show: true},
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
			<div className="h-full [container-type:size] [--ms3-map-max-height-default:calc(100cqh-2px)] [&_.ms3-viewport-button]:hidden!">
				<App />
			</div>
		</Instance>
	);
}
