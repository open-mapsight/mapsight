import {useDispatch, useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import {features, map} from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features as layer} from "@mapsight/ui/config/map/layers";
import createLocalStoragePlugin from "@mapsight/ui/plugins/browser/local-storage";

import {deselect, select} from "@mapsight/core/lib/feature-selections/actions";
import {createAllFeatureIdsSelector} from "@mapsight/core/lib/feature-selections/selectors";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";
import {mobileOptions} from "./mobile-options.ts";

const bridges = [
	["Mill", 10.5147, 52.2697],
	["Garden", 10.5158, 52.2665],
	["Weir", 10.5179, 52.2635],
] as const;
const stops = fc(
	bridges.map(([id, lon, lat]) =>
		pt(id, lon, lat, {
			markerCaption: id,
			mapsightIconId: "fa-bridge-water/#0369a1",
		}),
	),
);
const config = {
	...map(
		{osm: baseOsmLayer(), stops: layer("stops", true)},
		bsView(15, 11, 18, [10.516, 52.2666]),
	),
	...features({stops: plain(stops)}),
	featureSelections: {highlight: {features: []}},
};
const localStorageKey = "mapsight-bridge-passport";
const options = mobileOptions([
	"passport",
	createLocalStoragePlugin({
		localStorageKey,
		localStoragePaths: [["featureSelections", "highlight", "features"]],
	}),
]);
const visited = createAllFeatureIdsSelector("featureSelections", "highlight");

function Passport() {
	const dispatch = useDispatch();
	const ids = useSelector(visited);
	function check(id: string, checked: boolean) {
		// The storage plugin writes nested paths into an existing object.
		// eslint-disable-next-line n/no-unsupported-features/node-builtins -- Browser storage
		const storage = window.localStorage;
		if (!storage.getItem(localStorageKey))
			storage.setItem(localStorageKey, "{}");
		const action = checked ? select : deselect;
		dispatch(action("featureSelections", "highlight", id));
	}
	return (
		<div className="flex flex-wrap items-center gap-2 bg-sky-50 px-4 py-3 text-sm text-sky-950">
			<strong>Bridges crossed</strong>
			{bridges.map(([id]) => (
				<label
					key={id}
					className="flex items-center gap-2 rounded-full bg-white px-3 py-2 font-semibold"
				>
					<input
						type="checkbox"
						checked={ids.includes(id)}
						onChange={(event) => check(id, event.target.checked)}
					/>
					{id}
				</label>
			))}
			<output className="ml-auto">
				{ids.length} of {bridges.length} · Saved on this device
			</output>
		</div>
	);
}

export default function BridgePassport() {
	return (
		<Instance
			baseMapsightConfig={config}
			createOptions={options}
			styleFunction={examplesStyle}
		>
			<Passport />
			<App />
		</Instance>
	);
}
