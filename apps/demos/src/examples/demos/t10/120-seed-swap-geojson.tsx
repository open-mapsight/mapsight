import {useDispatch, useSelector} from "react-redux";

import Instance from "@mapsight/ui/components/instance";
import MapFrame from "@mapsight/ui/components/map-frame";
import {features, map} from "@mapsight/ui/config";
import {FEATURE_SELECTIONS} from "@mapsight/ui/config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "@mapsight/ui/config/feature/selections";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";

import {deselect, select} from "@mapsight/core/lib/feature-selections/actions";
import {createAllFeatureIdsSelector} from "@mapsight/core/lib/feature-selections/selectors";

import {baseOsmLayer, bsView, fc, jsonDataUrl, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {embedOptions} from "./embed-options.ts";

const sites = [
	pt("A", 10.522, 52.269, {
		name: "Allotment shed",
		mapsightIconId: "A/#047857",
	}),
	pt("B", 10.531, 52.271, {
		name: "Botanic garden",
		mapsightIconId: "B/#047857",
	}),
	pt("C", 10.527, 52.266, {
		name: "Community hall",
		mapsightIconId: "C/#047857",
	}),
];
const config = {
	...map({osm: baseOsmLayer(), sites: layer("sites", true)}, bsView(15)),
	...features({sites: plain(fc(sites))}),
	featureSelections: {select: {features: ["A", "B"]}},
};
const selectedIds = createAllFeatureIdsSelector(
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_SELECT,
);

function ExportSites() {
	const dispatch = useDispatch();
	const ids = useSelector(selectedIds);
	// Publish only the place names and geometries, leaving out marker styling.
	const places = sites
		.filter(({id}) => ids.includes(id))
		.map(({id, geometry, properties}) => ({
			type: "Feature" as const,
			id,
			geometry,
			properties: {name: properties.name},
		}));
	return (
		<div className="space-y-4 bg-emerald-950 p-5 text-white">
			<fieldset className="flex flex-wrap gap-3">
				<legend className="mb-3 text-xl font-bold">
					Seed swap locations
				</legend>
				{sites.map(({id, properties}) => (
					<label key={id} className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={ids.includes(id)}
							onChange={(event) => {
								const change = event.target.checked
									? select
									: deselect;
								dispatch(
									change(
										FEATURE_SELECTIONS,
										FEATURE_SELECTION_SELECT,
										id,
									),
								);
							}}
						/>
						{id} · {String(properties.name)}
					</label>
				))}
			</fieldset>
			<div className="flex flex-wrap items-center gap-3">
				<output>
					{places.length} of {sites.length} sites
				</output>
				{places.length > 0 && (
					<a
						className="rounded-lg bg-emerald-100 px-3 py-2 font-semibold text-emerald-950"
						href={jsonDataUrl(fc(places))}
						download="seed-swap.geojson"
					>
						Download GeoJSON
					</a>
				)}
			</div>
		</div>
	);
}

export default function SeedSwap() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={embedOptions}
			styleFunction={examplesStyle}
		>
			<div className="flex h-full flex-col">
				<ExportSites />
				<MapFrame
					className="min-h-72 flex-1"
					mapTitle="Seed swap locations"
				/>
			</div>
		</Instance>
	);
}
