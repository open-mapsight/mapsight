import {useState} from "react";
import {useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import PointInputControls from "@mapsight/ui/components/point-input";
import {map} from "@mapsight/ui/config";
import {formatCoordinateSpellings} from "@mapsight/ui/helpers/coordinates";

import {baseOsmLayer, bsView} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {editorOptions, sketch, sourceId} from "./editor.ts";

const config = map({osm: baseOsmLayer()}, bsView(16));
const createOptions = () => ({
	...editorOptions({
		displayStyle: "pointInput",
		draw: {active: true, type: "Point", replacePrevious: true},
	}),
	components: {
		MapOverlayTopRight: () => (
			<PointInputControls featureSourceId={sourceId} />
		),
	},
});

function Report() {
	const [issue, setIssue] = useState("Pothole");
	const point = useSelector(sketch)?.data?.features?.[0];
	const geometry = point?.geometry;
	const report = JSON.stringify({...point, properties: {issue}});
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<label>
				Issue{" "}
				<select
					className="rounded border border-slate-300 p-1"
					value={issue}
					onChange={(e) => setIssue(e.target.value)}
				>
					<option>Pothole</option>
					<option>Broken streetlight</option>
					<option>Blocked curb ramp</option>
				</select>
			</label>
			{geometry?.type === "Point" ? (
				<>
					<output>
						{
							formatCoordinateSpellings(
								geometry.coordinates[1]!,
								geometry.coordinates[0]!,
							).decimalDegrees
						}
					</output>
					<a
						className="ml-auto font-semibold text-amber-900 underline"
						download="issue.geojson"
						href={`data:application/geo+json,${encodeURIComponent(report)}`}
					>
						Save report
					</a>
				</>
			) : (
				<span>
					Click the map or focus it and use the arrow keys, then
					Enter.
				</span>
			)}
		</div>
	);
}

export default function ReportIssue() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Report />
			<App />
		</Instance>
	);
}
