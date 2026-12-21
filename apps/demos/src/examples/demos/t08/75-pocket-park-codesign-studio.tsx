import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import Polygon from "ol/geom/Polygon";
import {getArea} from "ol/sphere";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {map} from "@mapsight/ui/config";

import {setData} from "@mapsight/core/lib/feature-sources/actions";

import {baseOsmLayer, bsView, fc, poly} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const config = map({osm: baseOsmLayer()}, bsView(17));
const lawn = fc([
	poly(
		"meadow",
		[
			[
				[10.5258, 52.2682],
				[10.5276, 52.2683],
				[10.5274, 52.2693],
				[10.5261, 52.2695],
				[10.5258, 52.2682],
			],
		],
		{},
	),
]);
const createOptions = () =>
	editorOptions({
		data: lawn,
		draw: {active: true, type: "Polygon", replacePrevious: true},
		displayStyle: {
			style: "themed",
			ink: "#15803d",
			area: "rgba(22, 163, 74, 0.3)",
		},
	});

function ParkEstimate() {
	const dispatch = useDispatch();
	const shape = useSelector(sketch)?.data?.features?.[0]?.geometry;
	const area =
		shape?.type === "Polygon"
			? getArea(new Polygon(shape.coordinates), {projection: "EPSG:4326"})
			: 0;
	const trees = Math.floor(area / 250);
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<span>
				Draw a replacement park. Click the first corner to close it.
			</span>
			<output className="ml-auto font-semibold text-green-900">
				{Math.round(area).toLocaleString()} m² · {trees}{" "}
				{trees === 1 ? "tree" : "trees"} at 250 m² each
			</output>
			<button
				className="underline"
				onClick={() =>
					dispatch(setData("featureSources", sourceId, lawn))
				}
			>
				Reset
			</button>
		</div>
	);
}

export default function PocketPark() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<ParkEstimate />
			<App />
		</Instance>
	);
}
