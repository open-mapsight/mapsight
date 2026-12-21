import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import LineString from "ol/geom/LineString";
import {getLength} from "ol/sphere";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";

import {removeAllFeatures} from "@mapsight/core/lib/feature-sources/actions";
import {formatLength} from "@mapsight/core/lib/helpers/formatLength";

import {baseOsmLayer, bsView, fc, line, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const closure = fc([
	line(
		"works",
		[
			[10.525, 52.265],
			[10.527, 52.272],
		],
		{mapsightIconId: "stau"},
	),
	pt("closed", 10.526, 52.2685, {
		mapsightIconId: "vollsperrung///#b91c1c",
		markerCaption: "Closed",
	}),
]);
const config = {
	...map({osm: baseOsmLayer(), works: layer("works", true)}, bsView(15)),
	...features({works: plain(closure)}),
};
const createOptions = () =>
	editorOptions({
		drawStyle: "drawMeasure",
		displayStyle: "bikeway",
		draw: {active: true, type: "LineString", replacePrevious: true},
	});

function Distance() {
	const dispatch = useDispatch();
	const route = useSelector(sketch)?.data?.features?.[0]?.geometry;
	const length =
		route?.type === "LineString"
			? getLength(new LineString(route.coordinates), {
					projection: "EPSG:4326",
				})
			: 0;
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<span>
				Sketch a detour around the closure. Double-click to finish.
			</span>
			<output className="ml-auto font-semibold">
				{formatLength(length)}
			</output>
			<button
				className="underline disabled:opacity-50"
				disabled={!route}
				onClick={() =>
					dispatch(removeAllFeatures("featureSources", sourceId))
				}
			>
				Clear
			</button>
		</div>
	);
}

export default function CyclingDetour() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Distance />
			<App />
		</Instance>
	);
}
