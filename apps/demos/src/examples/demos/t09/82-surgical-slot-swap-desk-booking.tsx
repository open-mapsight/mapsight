import {useState} from "react";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import type {FeaturePlaceActionsProps} from "@mapsight/ui/components/place-actions";
import {featureList, features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSourceActions from "@mapsight/ui/hooks/useFeatureSourceActions";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

function desk(
	id: string,
	lon: number,
	lat: number,
	name: string,
	setup: string,
) {
	return pt(id, lon, lat, {
		name,
		mapsightIconId: `${id}/#4338ca`,
		listInformation: setup,
	});
}

const desks = fc([
	desk(
		"A1",
		10.525,
		52.269,
		"Atrium quiet pod",
		"Two 27″ monitors · €28/day",
	),
	desk("B4", 10.533, 52.272, "Oker standing desk", "34″ ultrawide · €32/day"),
	desk("C2", 10.517, 52.264, "Maker lab bench", "USB-C dock · €24/day"),
	desk("D7", 10.541, 52.262, "Corner suite", "Conference camera · €45/day"),
]);

const config = {
	...map(
		{osm: baseOsmLayer(), desks: interactiveFeatures("desks", true)},
		bsView(13),
	),
	...features({desks: plain(desks)}),
	...featureList("desks", true),
};

function ReserveDesk({feature}: FeaturePlaceActionsProps) {
	const {updateFeatureProperty} = useFeatureSourceActions<{
		reserved: boolean;
	}>("desks");
	const reserved = feature.properties.reserved === true;
	function toggle() {
		updateFeatureProperty(feature.id, "reserved", !reserved);
	}

	return (
		<div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-indigo-50 p-3 text-indigo-950">
			<p role="status" className="font-semibold">
				Desk {feature.id} ·{" "}
				{reserved ? "Reserved for today" : "Available today"}
			</p>
			<button
				type="button"
				onClick={toggle}
				className="rounded-md bg-indigo-700! px-3! py-2! font-semibold text-white!"
			>
				{reserved ? "Cancel reservation" : "Reserve desk"}
			</button>
		</div>
	);
}

export default function DeskBookingDemo() {
	const [options] = useState<CreateOptions>(() => ({
		lang: "en",
		plugins: createDefaultPlugins(),
		components: {
			MapOverlayTopRight: () => null,
			FeaturePlaceActions: ReserveDesk,
		},
		uiState: {
			map: {show: true},
			list: {show: true, sortControl: false, filterControl: false},
			pageTitle: {show: false},
			searchInMap: false,
			viewToggle: {show: false},
		},
	}));

	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<div className="md:[&_.ms3-map-wrapper]:min-h-[340px]!">
				<App />
			</div>
		</Instance>
	);
}
