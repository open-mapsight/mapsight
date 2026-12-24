import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import useMapInteraction from "@mapsight/ui/hooks/useMapInteraction";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {removeAllFeatures} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import type {Definition} from "@mapsight/core/ol-proxy";
import DrawInteraction from "@mapsight/core/ol-proxy/definitions/interaction/DrawInteraction";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const notes = layer("notes", true, false, {}, "drawMeasure", {
	projection: "EPSG:4326",
});
const base = map(
	{osm: baseOsmLayer(), trees: layer("trees", true), notes},
	bsView(16),
);
const config = {
	...base,
	...features({
		trees: plain(
			fc([
				pt("elm", 10.5249, 52.2692, {
					mapsightIconId: "fa-tree/#047857",
					markerCaption: "Elm",
				}),
				pt("ash", 10.5282, 52.2682, {
					mapsightIconId: "fa-tree/#047857",
					markerCaption: "Ash",
				}),
			]),
		),
		notes: plain(fc([])),
	}),
	map: {
		...base.map,
		interactions: {
			...base.map.interactions,
			pen: {
				type: DrawInteraction.type,
				options: {
					active: true,
					type: "LineString",
					freehand: true,
					style: "drawMeasure",
					source: notes.options?.source,
				},
			},
		},
	},
};
const createOptions = () => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: createDefaultPlugins({
		olProxy: {dependencies: [DrawInteraction] as Definition[]},
	}),
	uiState: {searchInMap: false, map: {show: true}},
});
const strokes = createFilteredFeatureSourceSelector("featureSources", "notes");

function PenTools() {
	const dispatch = useDispatch();
	const [drawing, setDrawing] = useMapInteraction("pen");
	const count = useSelector(strokes)?.data?.features?.length ?? 0;
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<button
				type="button"
				aria-pressed={drawing}
				className="rounded border px-3 py-2 font-semibold aria-pressed:bg-blue-800 aria-pressed:text-white"
				onClick={() => setDrawing(!drawing)}
			>
				Freehand pen
			</button>
			<span>
				{drawing
					? "Drag to circle a tree. Release to finish."
					: "Drag to pan. Turn on the pen to draw."}
			</span>
			<output className="ml-auto font-semibold">
				{count} {count === 1 ? "stroke" : "strokes"}
			</output>
			<button
				type="button"
				className="underline disabled:opacity-40"
				disabled={!count}
				onClick={() =>
					dispatch(removeAllFeatures("featureSources", "notes"))
				}
			>
				Clear notes
			</button>
		</div>
	);
}

export default function FreehandNotes() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<PenTools />
			<App />
		</Instance>
	);
}
