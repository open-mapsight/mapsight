import "@mapsight/traffic-style/pictograms-fontawesome";

import {useState} from "react";

import {uiIconSrc} from "@mapsight/traffic-style/icon";
import {listPictogramIds} from "@mapsight/traffic-style/pictograms";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";

import {BS_LON_LAT, baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const catalog = listPictogramIds().filter((id) => id.startsWith("fa-"));
const initial = "fa-campground";
const pin = pt("gate", ...BS_LON_LAT, {
	name: "Festival entrance",
	description:
		"Choose a pictogram above the map to print a matching sign for the entrance.",
	markerCaption: "Festival entrance",
	mapsightIconId: initial,
});

const config = {
	...map(
		{osm: baseOsmLayer(), signs: interactiveFeatures("signs", true)},
		bsView(15),
	),
	...features({signs: plain(fc([pin]))}),
};

function IconPicker() {
	const {updateFeatureProperty} = useFeatureSourceActions("signs");
	const [id, setId] = useState(initial);
	const icon = uiIconSrc(id, "default");
	function choose(next: string) {
		setId(next);
		updateFeatureProperty("gate", "mapsightIconId", next);
	}

	return (
		<>
			<label className="flex items-center gap-2">
				Pictogram
				<select
					className="max-w-[56vw] rounded border border-slate-400 bg-white p-1"
					value={id}
					onChange={(event) => choose(event.currentTarget.value)}
				>
					{catalog.map((key) => (
						<option key={key}>{key}</option>
					))}
				</select>
			</label>
			{icon && (
				<a
					className="inline-flex items-center gap-2 font-semibold underline"
					download={`${id}.svg`}
					href={icon.src}
				>
					<img
						src={icon.src}
						alt=""
						height={icon.height}
						width={icon.width}
					/>
					Download SVG
				</a>
			)}
		</>
	);
}

export default function FestivalSign() {
	return (
		<IconMap config={config}>
			<IconPicker />
		</IconMap>
	);
}
