import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import type DragBox from "ol/interaction/DragBox";
import {fromLonLat} from "ol/proj";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import {getMapController} from "@mapsight/ui/hooks/useMapController";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import {createFeatureSelectionSelector} from "@mapsight/core/lib/feature-selections/selectors";
import DragBoxInteraction from "@mapsight/core/ol-proxy/definitions/interaction/DragBoxInteraction";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const trees = Array.from({length: 24}, (_, i) =>
	pt(
		`tree-${i}`,
		10.5239 + (i % 6) * 0.00116,
		52.26782 + Math.floor(i / 6) * 0.00072,
		{mapsightIconId: "parkanlage/#166534"},
	),
);
const config = {
	...map({osm: baseOsmLayer(), trees: layer("trees", true)}, bsView(16)),
	...features({trees: plain(fc(trees))}),
	featureSelections: {highlight: {features: []}},
};
const box = {...DragBoxInteraction, type: "OrchardBox", eventMap: ["boxend"]};
config.map.interactions = {
	...config.map.interactions,
	pick: {
		type: box.type,
		options: {className: "border-2 border-blue-800 bg-blue-400/25"},
	},
};

const choose = (ids: string[]) =>
	selectExclusively("featureSelections", "highlight", ids);
const selection = createFeatureSelectionSelector(
	"featureSelections",
	"highlight",
);
function idsInside(box: DragBox) {
	const area = box.getGeometry();
	const inside = trees.filter(
		({geometry}) =>
			geometry.type === "Point" &&
			area.intersectsCoordinate(fromLonLat(geometry.coordinates)),
	);
	return inside.map((tree) => tree.id);
}

const createOptions = (): CreateOptions => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: [
		...createDefaultPlugins({olProxy: {dependencies: [box]}}),
		[
			"harvest",
			{
				afterCreate({store}) {
					if (!store) return;
					getMapController(store)?.on(
						"OrchardBox.pick.boxend",
						({target}: {target: DragBox}) => {
							store.dispatch(choose(idsInside(target)));
						},
					);
				},
			},
		],
	],
	uiState: {searchInMap: false, map: {show: true}},
});

function Harvest() {
	const dispatch = useDispatch();
	const count = useSelector(selection)?.features.length ?? 0;
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<span>Drag a box around the trees to harvest.</span>
			<output className="ml-auto font-semibold">
				{count} of {trees.length} trees
			</output>
			<button
				className="underline"
				onClick={() => dispatch(choose(trees.map((tree) => tree.id)))}
			>
				Select all
			</button>
			<button className="underline" onClick={() => dispatch(choose([]))}>
				Clear
			</button>
		</div>
	);
}

export default function OrchardSelection() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Harvest />
			<App />
		</Instance>
	);
}
