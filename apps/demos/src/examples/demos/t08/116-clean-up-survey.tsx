import {useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {
	addFeatures,
	removeFeatures,
} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const sample = {mapsightIconId: "fa-water/#0369a1", markerCaption: "Sample"};
const test = {mapsightIconId: "T/#b45309", markerCaption: "Test"};
const tests = [
	pt("t1", 10.5232, 52.2685, test),
	pt("t2", 10.5281, 52.271, test),
	pt("t3", 10.5308, 52.2667, test),
];
const readings = fc([
	pt("a", 10.522, 52.2712, sample),
	pt("b", 10.5298, 52.2692, sample),
	pt("c", 10.5262, 52.2665, sample),
	...tests,
]);
const config = {
	...map(
		{osm: baseOsmLayer(), readings: layer("readings", true)},
		bsView(15),
	),
	...features({readings: plain(readings)}),
};
const createOptions = () => ({
	lang: "en",
	imagesUrl: "/img/",
	plugins: createDefaultPlugins(),
	uiState: {searchInMap: false, map: {show: true}},
});
const survey = createFilteredFeatureSourceSelector(
	"featureSources",
	"readings",
);
const testIds = tests.map(({id}) => id);

function Cleanup() {
	const dispatch = useDispatch();
	const data = useSelector(survey)?.data;
	const points = data?.features ?? [];
	const hasTests = points.some(({id}) => testIds.includes(id));
	function toggleTests() {
		dispatch(
			hasTests
				? removeFeatures("featureSources", "readings", testIds)
				: addFeatures("featureSources", "readings", tests),
		);
	}
	return (
		<div className="flex flex-wrap items-center gap-3 p-3 text-sm">
			<button
				type="button"
				className="rounded bg-slate-800 px-3 py-2 font-semibold text-white"
				onClick={toggleTests}
			>
				{hasTests ? "Remove test points" : "Restore test points"}
			</button>
			<output className="font-semibold">{points.length} readings</output>
			<a
				className="ml-auto underline"
				download="water-survey.geojson"
				href={`data:application/geo+json,${encodeURIComponent(JSON.stringify(data))}`}
			>
				Save GeoJSON
			</a>
		</div>
	);
}

export default function SurveyCleanup() {
	const [options] = useState(createOptions);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Cleanup />
			<App />
		</Instance>
	);
}
