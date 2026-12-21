import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapZoom from "@mapsight/ui/hooks/useMapZoom";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {
	BS_CENTER_3857,
	baseOsmLayer,
	bsView,
	fc,
	lonLatTo3857,
	pt,
} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel} from "./map-panel.tsx";

const hubs = [
	{name: "Hauptbahnhof", lon: 10.5397, lat: 52.2528},
	{name: "Rathaus", lon: 10.5268, lat: 52.2646},
	{name: "Campus", lon: 10.5306, lat: 52.2752},
];

const services = {
	Bus: "fa-bus/#0369a1",
	Bikes: "fa-bicycle/#15803d",
	Carshare: "fa-car/#7c3aed",
	Lockers: "fa-boxes-packing/#b45309",
};

const stops = hubs.flatMap(({name, lon, lat}) =>
	Object.entries(services).map(([label, icon]) =>
		pt(`${name}-${label}`, lon, lat, {
			name: `${name} · ${label}`,
			mapsightIconId: icon,
			markerCaption: label,
		}),
	),
);

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			hubs: interactiveFeatures("hubs", true, {}, "features", {
				clusterFeatures: true,
				clusterFeaturesOptions: {
					distance: 32,
					spreadRadius: 62,
					spreadFeaturesIfCloseToMinResolution: true,
					properties: {mapsightIconId: "H/#075985"},
				},
			}),
		},
		bsView(13, 10, 18),
	),
	...features({hubs: plain(fc(stops))}),
};

const options = {
	lang: "en",
	plugins: createDefaultPlugins(),
	uiState: {map: {show: true}},
};

function HubControls() {
	const {animate} = useMapActions();
	const {zoom} = useMapZoom();
	const fly = (center: number[], level: number) =>
		animate({center, zoom: level, duration: 450});

	return (
		<MapPanel>
			<button
				type="button"
				className="rounded-md bg-slate-800 px-3 py-1.5 text-white"
				onClick={() => fly(BS_CENTER_3857, 13)}
			>
				Overview
			</button>
			{hubs.map(({name, lon, lat}) => (
				<button
					key={name}
					type="button"
					className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-medium text-emerald-900 hover:bg-emerald-100"
					onClick={() => fly(lonLatTo3857(lon, lat), 18)}
				>
					{name}
				</button>
			))}
			<span className="ml-auto text-slate-600">
				Zoom {zoom} · Choose a hub to separate its four services.
			</span>
		</MapPanel>
	);
}

export default function MobilityHubRadialSpiderfyDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<HubControls />
		</Instance>
	);
}
