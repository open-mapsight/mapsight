import {useState} from "react";
import {useSelector} from "react-redux";

import {transform} from "ol/proj";
import {register} from "ol/proj/proj4";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import PointInputControls from "@mapsight/ui/components/point-input";
import {map} from "@mapsight/ui/config";
import {formatCoordinateSpellings} from "@mapsight/ui/helpers/coordinates";

import {ProjectionsController} from "@mapsight/core/lib/projections/controller";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const projection = "EPSG:25832";
const proj4 = ProjectionsController.getProj4();
proj4.defs(projection, "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs");
register(proj4);

const config = map({osm: baseOsmLayer()}, bsView(15));
const createOptions = () => ({
	...editorOptions({
		projection,
		data: {
			...fc([pt("survey", 604100, 5792200, {})]),
			crs: {type: "name", properties: {name: projection}},
		},
		displayStyle: "pointInput",
		draw: {active: true, type: "Point", replacePrevious: true},
	}),
	components: {
		MapOverlayTopRight: () => (
			<PointInputControls featureSourceId={sourceId} />
		),
	},
});

function SurveyReadout() {
	const point = useSelector(sketch)?.data?.features?.[0]?.geometry;
	if (point?.type !== "Point") return null;
	const [east, north] = point.coordinates;
	const [lon, lat] = transform(point.coordinates, projection, "EPSG:4326");
	return (
		<output className="flex flex-wrap gap-x-6 p-3 text-sm tabular-nums">
			<strong>
				UTM 32N · {east!.toFixed(2)} m E, {north!.toFixed(2)} m N
			</strong>
			<span>WGS84 · {formatCoordinateSpellings(lat!, lon!).dms}</span>
		</output>
	);
}

export default function SurveyPoint() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<SurveyReadout />
			<App />
		</Instance>
	);
}
