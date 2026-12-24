import {useEffect} from "react";

import {toLonLat} from "ol/proj";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as featureLayer} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapView from "@mapsight/ui/hooks/useMapView";
import useMapZoom from "@mapsight/ui/hooks/useMapZoom";
import createLangPlugin from "@mapsight/ui/plugins/common/lang";
import createOlProxyPlugin from "@mapsight/ui/plugins/common/ol-proxy";
import type {CreateOptions} from "@mapsight/ui/types";

import type {FeatureSourceData} from "@mapsight/core/lib/feature-sources/types";
import type {MapViewState} from "@mapsight/core/lib/map/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const chargers = fc([
	pt("c1", 10.525, 52.269, {name: "Central plaza"}),
	pt("c2", 10.537, 52.273, {name: "East hub"}),
	pt("c3", 10.515, 52.263, {name: "South plaza"}),
]);
const works = fc([
	pt("w1", 10.528, 52.267, {name: "Lane closure", severity: "warning"}),
	pt("w2", 10.517, 52.273, {name: "Utility work", severity: "warning"}),
	pt("w3", 10.539, 52.265, {name: "Signals", severity: "warning"}),
]);

function makeConfig(data: FeatureSourceData, style: string) {
	return {
		...map(
			{
				osm: baseOsmLayer(),
				sites: featureLayer("sites", true, false, {}, style),
			},
			bsView(14),
		),
		...features({sites: plain(data)}),
	};
}
const primary = makeConfig(chargers, "evClusters");
const secondary = makeConfig(works, "outageClusters");
secondary.map.interactions = {};

const options: CreateOptions = {
	lang: "en",
	plugins: [
		["lang", createLangPlugin()],
		["olProxy", createOlProxyPlugin()],
	],
};

function Pane({label, readOnly = false}: {label: string; readOnly?: boolean}) {
	const view = useMapView();
	const center = view?.center && toLonLat(view.center);
	const {zoom, zoomIn, zoomOut} = useMapZoom();
	return (
		<MapFrame
			className="min-h-0 overflow-hidden"
			mapTitle={label}
			enableKeyboardControl={!readOnly}
		>
			<div className="absolute top-3 left-3 rounded-lg bg-slate-950 px-3 py-2 text-sm text-white shadow">
				<strong
					className={readOnly ? "text-amber-300" : "text-green-300"}
				>
					{label}
				</strong>
				<div className="font-mono">
					{center?.[1]?.toFixed(4)}°, {center?.[0]?.toFixed(4)}° · Z
					{zoom}
				</div>
			</div>
			{!readOnly && (
				<div className="absolute top-3 right-3 rounded-lg bg-white text-xl font-bold shadow">
					<button
						type="button"
						className="size-10"
						aria-label="Zoom out"
						onClick={zoomOut}
					>
						−
					</button>
					<button
						type="button"
						className="size-10"
						aria-label="Zoom in"
						onClick={zoomIn}
					>
						+
					</button>
				</div>
			)}
		</MapFrame>
	);
}

// This component dispatches into the second Instance, never back into the first.
function FollowView({view}: {view?: MapViewState}) {
	const {animate} = useMapActions();
	useEffect(() => {
		if (!view?.center || !view.resolution) return;
		const {center, resolution, rotation} = view;
		animate({center, resolution, rotation, duration: 0});
	}, [animate, view]);
	return <Pane label="Roadworks" readOnly />;
}

function Comparison() {
	const view = useMapView();
	return (
		<div className="grid h-full min-h-96 grid-rows-2 gap-1 bg-slate-950 md:grid-cols-2 md:grid-rows-1">
			<Pane label="Charging stations" />
			<Instance
				baseMapsightConfig={secondary}
				createOptions={options}
				styleFunction={examplesStyle}
			>
				<FollowView view={view} />
			</Instance>
		</div>
	);
}

export default function SynchronizedMapsDemo() {
	return (
		<Instance
			baseMapsightConfig={primary}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Comparison />
		</Instance>
	);
}
