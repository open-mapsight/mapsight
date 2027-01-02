import {useState} from "react";
import {useDispatch} from "react-redux";

import GPX from "ol/format/GPX";
import GeoJSON from "ol/format/GeoJSON";
import KML from "ol/format/KML";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {setData} from "@mapsight/core/lib/feature-sources/actions";

import {BS_CENTER_3857, baseOsmLayer, fc, line} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const sample = fc([
	line(
		"loop",
		[
			[10.52, 52.269],
			[10.524, 52.272],
			[10.532, 52.271],
			[10.533, 52.267],
			[10.524, 52.266],
			[10.52, 52.269],
		],
		{},
	),
]);
const style = {
	style: "themed",
	ink: "#035e72",
	area: "rgba(3, 94, 114, 0.2)",
};
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			tracks: layer("tracks", true, false, {}, style, {
				fitAllFeaturesInView: true,
			}),
		},
		{center: BS_CENTER_3857, zoom: 14, maxZoom: 18},
	),
	...features({tracks: plain(sample)}),
};
const createOptions = () => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: createDefaultPlugins(),
	uiState: {searchInMap: false, map: {show: true}},
});

function DropZone() {
	const dispatch = useDispatch();
	const [status, setStatus] = useState("Showing the sample loop.");
	async function load(file?: File) {
		if (!file) return;
		try {
			const reader = /\.gpx$/i.test(file.name)
				? new GPX()
				: new KML({extractStyles: false});
			const parts = reader.readFeatures(await file.text());
			const writer = new GeoJSON();
			// Keep just the geometry. The file's labels, descriptions and icons stay out of the UI.
			const shapes = parts.flatMap((part, i) => {
				const geometry = part.getGeometry();
				if (!geometry?.getExtent().every(Number.isFinite)) return [];
				return [
					{
						type: "Feature" as const,
						id: String(i),
						properties: {},
						geometry: writer.writeGeometryObject(geometry),
					},
				];
			});
			if (!shapes.length) throw new Error();
			dispatch(setData("featureSources", "tracks", fc(shapes)));
			setStatus(
				`${file.name} · ${shapes.length} ${shapes.length === 1 ? "feature" : "features"}`,
			);
		} catch {
			setStatus("No usable geometry. Try a GPX or KML file.");
		}
	}
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			onDragOver={(e) => e.preventDefault()}
			onDrop={(e) => {
				e.preventDefault();
				void load(e.dataTransfer.files[0]);
			}}
		>
			<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
				<label className="rounded border border-dashed px-3 py-1 font-semibold focus-within:ring">
					Drop or choose GPX / KML
					<input
						type="file"
						accept=".gpx,.kml"
						className="sr-only"
						onChange={(e) => {
							void load(e.target.files?.[0]);
							e.target.value = "";
						}}
					/>
				</label>
				<output className="min-w-0 break-all">{status}</output>
				<button
					className="ml-auto underline"
					onClick={() => {
						dispatch(setData("featureSources", "tracks", sample));
						setStatus("Showing the sample loop.");
					}}
				>
					Reset
				</button>
			</div>
			<App />
		</div>
	);
}

export default function TrackDrop() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<DropZone />
		</Instance>
	);
}
