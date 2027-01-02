import {fromLonLat} from "ol/proj";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useMapActions from "@mapsight/ui/hooks/useMapActions";
import useMapZoom from "@mapsight/ui/hooks/useMapZoom";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {examplesStyle} from "../../shared/styles.ts";
import {config, studios} from "./studios.ts";

const options: CreateOptions = {
	lang: "en",
	plugins: createMapPlugins(),
};

function ShowroomFinder() {
	const {animate} = useMapActions();
	const {selectedId, select} = useFeatureSelection();
	const {zoom, zoomIn, zoomOut} = useMapZoom();

	function visit({id, lon, lat}: (typeof studios)[number]) {
		select(id);
		animate({
			center: fromLonLat([lon, lat]),
			zoom: 15,
			duration: 350,
		});
	}

	return (
		<div className="grid h-full grid-rows-[auto_1fr] bg-slate-950 md:grid-cols-[17rem_1fr] md:grid-rows-1">
			<aside className="p-4 text-white">
				<h2 className="mb-3 text-lg font-bold">Open studios</h2>
				<div className="grid grid-cols-2 gap-2 md:grid-cols-1">
					{studios.map((studio) => (
						<button
							key={studio.id}
							type="button"
							aria-pressed={studio.id === selectedId}
							onClick={() => visit(studio)}
							className="rounded-lg bg-slate-800 p-3 text-left hover:bg-slate-700 aria-pressed:bg-indigo-700"
						>
							<strong>
								{studio.id} · {studio.name}
							</strong>
							<span className="block text-sm text-indigo-100">
								{studio.specialty}
							</span>
						</button>
					))}
				</div>
			</aside>
			<MapFrame
				className="min-h-72"
				mapTitle="Open studios in Braunschweig"
			>
				<div className="absolute top-3 right-3 flex items-center rounded-lg bg-white font-semibold shadow-lg">
					<button
						type="button"
						aria-label="Zoom out"
						className="size-10 text-xl"
						onClick={zoomOut}
					>
						−
					</button>
					<span className="px-2">Zoom {zoom}</span>
					<button
						type="button"
						aria-label="Zoom in"
						className="size-10 text-xl"
						onClick={zoomIn}
					>
						+
					</button>
				</div>
			</MapFrame>
		</div>
	);
}

export default function OpenStudios() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<ShowroomFinder />
		</Instance>
	);
}
