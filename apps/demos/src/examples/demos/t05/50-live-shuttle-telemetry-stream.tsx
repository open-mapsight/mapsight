import {useEffect, useRef, useState} from "react";
import {useDispatch} from "react-redux";

import LineString from "ol/geom/LineString";
import {toLonLat} from "ol/proj";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import {plain} from "@mapsight/ui/config/feature/sources";
import {
	interactiveFeatures,
	features as layer,
} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {updateFeatureGeometry} from "@mapsight/core/lib/feature-sources/actions";

import {baseOsmLayer, bsView, fc, line, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel, OverviewButton, initialFit} from "./map-panel.tsx";

function shuttle(
	id: string,
	color: string,
	seconds: number,
	stops: [number, number][],
) {
	const loop = [...stops, stops[0]!];
	const route = line(`${id}-route`, loop, {
		name: id,
		fill: color,
		"fill-opacity": 0,
		stroke: color,
		"stroke-width": 3,
		"stroke-opacity": 0.8,
	});
	const vehicle = pt(id, ...stops[0]!, {
		mapsightIconId: `fa-bus/${color}`,
		markerCaption: id,
	});
	const path = new LineString(loop).transform("EPSG:4326", "EPSG:3857");
	return {id, color, seconds, route, vehicle, path};
}

const shuttles = [
	shuttle("Campus", "#0369a1", 34, [
		[10.525, 52.273],
		[10.535, 52.276],
		[10.542, 52.271],
		[10.534, 52.266],
		[10.524, 52.268],
	]),
	shuttle("Station", "#b45309", 26, [
		[10.539, 52.253],
		[10.531, 52.259],
		[10.523, 52.263],
		[10.528, 52.256],
	]),
	shuttle("Ring", "#7c3aed", 50, [
		[10.514, 52.264],
		[10.526, 52.279],
		[10.548, 52.274],
		[10.542, 52.258],
		[10.519, 52.256],
	]),
];

const config = {
	...map(
		{
			osm: baseOsmLayer(),
			routes: layer(
				"routes",
				true,
				false,
				{},
				"simplestyle",
				initialFit(14),
			),
			fleet: interactiveFeatures("fleet", true, {}, "features", {
				fitFeaturesInViewSelections: [],
				centerFeaturesInViewSelections: ["select"],
				centerFeaturesInViewOptions: {duration: 180},
			}),
		},
		bsView(14),
	),
	...features({
		routes: plain(fc(shuttles.map((s) => s.route))),
		fleet: plain(fc(shuttles.map((s) => s.vehicle))),
	}),
};
const options = {
	lang: "en",
	plugins: createDefaultPlugins(),
	uiState: {map: {show: true}},
};

function TrackingControls() {
	const {animate} = useMapActions();
	const {selectedId: selected, select} = useFeatureSelection();
	const dispatch = useDispatch();
	const [playing, setPlaying] = useState(true);
	const elapsed = useRef(0);

	useEffect(() => {
		if (!playing) return;
		const timer = window.setInterval(() => {
			elapsed.current += 0.25;
			for (const {id, path, seconds} of shuttles) {
				const center = path.getCoordinateAt(
					(elapsed.current % seconds) / seconds,
				);
				dispatch(
					updateFeatureGeometry(FEATURE_SOURCES, "fleet", id, {
						type: "Point",
						coordinates: toLonLat(center),
					}),
				);
				if (id === selected) animate({center, duration: 210});
			}
		}, 250);
		return () => window.clearInterval(timer);
	}, [animate, dispatch, playing, selected]);

	return (
		<MapPanel>
			<button
				type="button"
				className="rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-white"
				onClick={() => setPlaying(!playing)}
			>
				{playing ? "Pause" : "Play"}
			</button>
			<span>Follow a shuttle</span>
			{shuttles.map(({id, color}) => (
				<button
					type="button"
					key={id}
					aria-pressed={selected === id}
					className="rounded-full border-2 px-3 py-1 font-semibold"
					style={{
						borderColor: color,
						backgroundColor: selected === id ? color : "white",
						color: selected === id ? "white" : color,
					}}
					onClick={() => select(id)}
				>
					{id}
				</button>
			))}
			<OverviewButton layer="routes" maxZoom={14} />
		</MapPanel>
	);
}

export default function LiveShuttleTelemetryStreamDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={options}
		>
			<TrackingControls />
		</Instance>
	);
}
