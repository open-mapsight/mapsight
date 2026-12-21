import {useMemo} from "react";

import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {MapPanel, OverviewButton} from "./map-panel.tsx";

const sites = [
	["A", 10.507, 52.266],
	["B", 10.526, 52.278],
	["C", 10.545, 52.26],
] as const;
const lockers = sites.flatMap(([site, lon, lat]) =>
	["1", "2", "3", "4"].map((number, i) => {
		const id = site + number;
		return pt(id, lon + (i % 2) * 0.0016, lat + Math.floor(i / 2) * 0.001, {
			mapsightIconId: `${id}/#0369a1`,
		});
	}),
);

const fit = {maxZoom: 17, duration: 350, skipIfInView: false};
const config = {
	...map(
		{
			osm: baseOsmLayer(),
			lockers: interactiveFeatures("lockers", true, {}, "features", {
				clusterFeatures: true,
				clusterFeaturesOptions: {
					distance: 32,
					properties: {mapsightIconId: "fa-boxes-packing/#075985"},
					fitInViewSelections: ["select"],
					fitInViewOptions: fit,
				},
				fitFeaturesInViewOptions: fit,
			}),
		},
		bsView(13),
	),
	...features({lockers: plain(fc(lockers))}),
};

function LockerPicker() {
	const {selectedId: selected, select} = useFeatureSelection();

	return (
		<MapPanel>
			<label className="font-semibold">
				Parcel locker{" "}
				<select
					className="rounded border border-slate-400 bg-white p-2"
					value={selected ?? ""}
					onChange={(e) => select(e.target.value)}
				>
					<option value="" disabled>
						Choose a code
					</option>
					{lockers.map(({id}) => (
						<option key={id}>{id}</option>
					))}
				</select>
			</label>
			<span>Find a locker by code or open a group on the map.</span>
			<OverviewButton layer="lockers" maxZoom={13} />
		</MapPanel>
	);
}

export default function ParcelLockers() {
	const options = useMemo(
		() => ({lang: "en", plugins: createDefaultPlugins()}),
		[],
	);
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<LockerPicker />
		</Instance>
	);
}
