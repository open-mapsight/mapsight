import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {map} from "@mapsight/ui/config";

import {redo, undo} from "@mapsight/core/lib/feature-sources/actions";
import {canRedo, canUndo} from "@mapsight/core/lib/feature-sources/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const config = map({osm: baseOsmLayer()}, bsView(15));
const createOptions = () =>
	editorOptions({
		enableHistory: true,
		draw: {active: true, type: "Point"},
		displayStyle: "pointInput",
		data: fc([pt("roost", 10.529, 52.27, {})]),
	});

function History() {
	const dispatch = useDispatch();
	const source = useSelector(sketch);
	const count = source?.data?.features?.length ?? 0;
	// Each edit adds one point, so a valid redo must add one sighting.
	const nextCount = source?.dataHistory?.future[0]?.data?.features?.length;
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<span>Click each place you spotted a bird.</span>
			<output className="ml-auto font-semibold">
				{count} {count === 1 ? "sighting" : "sightings"}
			</output>
			<button
				className="rounded border px-3 py-1 disabled:opacity-40"
				disabled={!source || !canUndo(source)}
				onClick={() => dispatch(undo("featureSources", sourceId))}
			>
				Undo
			</button>
			<button
				className="rounded border px-3 py-1 disabled:opacity-40"
				disabled={
					!source || !canRedo(source) || nextCount !== count + 1
				}
				onClick={() => dispatch(redo("featureSources", sourceId))}
			>
				Redo
			</button>
		</div>
	);
}

export default function BirdCount() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<History />
			<App />
		</Instance>
	);
}
