import {useState} from "react";

import {toLonLat} from "ol/proj";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapView from "@mapsight/ui/hooks/useMapView";

import {baseOsmLayer, bsView, fc, lonLatTo3857, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const pins = fc([
	pt("north", 10.518, 52.269, {
		mapsightIconId: "N/#0369a1",
		markerCaption: "River walk",
	}),
	pt("mid", 10.524, 52.2645, {
		mapsightIconId: "C/#0369a1",
		markerCaption: "Old town",
	}),
	pt("south", 10.53, 52.2605, {
		mapsightIconId: "S/#0369a1",
		markerCaption: "Garden",
	}),
]);
const focus = [10.524, 52.2645] as const;
const config = {
	...map(
		{osm: baseOsmLayer(), pins: interactiveFeatures("pins", true)},
		bsView(14, 11, 18, focus),
	),
	...features({pins: plain(pins)}),
};

function BookmarkEditor() {
	const {animate} = useMapActions();
	const view = useMapView();
	const [saved, setSaved] = useState<{
		center: number[];
		resolution: number;
	}>();
	const center = view?.center;
	const resolution = view?.resolution;
	const position = (point: number[]) =>
		toLonLat(point)
			.map((value) => value.toFixed(5))
			.join(" / ");
	return (
		<div className="flex h-full min-h-[520px] flex-col bg-slate-100 text-slate-900">
			<header className="flex flex-wrap items-center justify-between gap-2 p-4">
				<h2 className="font-serif text-2xl">Frame the cover map</h2>
				<code className="text-xs">
					{center && position(center)} · z{view?.zoom}
				</code>
			</header>
			<MapFrame
				className="mx-4 min-h-72 flex-1 overflow-hidden rounded-lg border-4 border-white shadow-sm"
				mapTitle="Cover map. Pan and zoom to frame a location."
			/>
			<footer className="flex flex-wrap items-center gap-3 p-4 text-sm">
				<button
					type="button"
					className="rounded-lg bg-sky-800 px-3 py-2 font-semibold text-white"
					disabled={!center || !resolution}
					onClick={() => {
						if (center && resolution)
							setSaved({center, resolution});
					}}
				>
					Save this view
				</button>
				<button
					type="button"
					className="rounded-lg border border-slate-300 bg-white px-3 py-2"
					onClick={() =>
						animate({
							center: lonLatTo3857(...focus),
							zoom: 13,
							duration: 400,
						})
					}
				>
					City overview
				</button>
				<button
					type="button"
					className="rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:opacity-45"
					disabled={!saved}
					onClick={() => saved && animate({...saved, duration: 400})}
				>
					Restore view
				</button>
				<span role="status" className="text-xs text-slate-600">
					{saved
						? `Saved · ${position(saved.center)} · resolution ${saved.resolution.toFixed(2)}`
						: "Pan and zoom, then save your view for this session."}
				</span>
			</footer>
		</div>
	);
}

export default function EditorialCameraBookmarkDemo() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={examplesStyle}
			createOptions={embedOptions}
		>
			<BookmarkEditor />
		</Instance>
	);
}
