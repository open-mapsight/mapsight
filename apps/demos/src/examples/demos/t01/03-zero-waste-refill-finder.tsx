import {useDispatch, useSelector} from "react-redux";

import * as config from "@mapsight/ui/config";
import {
	TAG_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import {setTagVisible} from "@mapsight/ui/store/actions";
import {createTagVisibleSelector} from "@mapsight/ui/store/selectors";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const refills = [
	[10.5295, 52.2624, "Kornkammer", "Grains and spices", true],
	[10.5172, 52.2646, "Okerhof", "Farm milk and yogurt", true],
	[10.5256, 52.2738, "Soap studio", "Shampoo and hand soap", false],
	[10.5352, 52.2571, "The dry pantry", "Pulses and pasta", true],
	[10.5096, 52.2582, "Südstraße oil bar", "Vinegar and olive oil", false],
] as const;

const shops = fc(
	refills.map(([lon, lat, name, goods, loansJars]) =>
		pt(name, lon, lat, {
			name,
			mapsightIconId: loansJars
				? "fa-recycle/#047857"
				: "fa-seedling/#b45309",
			listInformation: goods,
			description: loansJars
				? "Borrow a jar for a refundable deposit."
				: "Bring a clean container.",
			tagGroups: {
				Containers: {
					tags: loansJars ? ["Deposit jar"] : ["Bring your own"],
				},
			},
		}),
	),
);

const jarTag = ["shops", "Containers", "Deposit jar"] as const;
const depositFilter = createTagVisibleSelector(...jarTag);

function JarFilter() {
	const dispatch = useDispatch();
	const checked = useSelector(depositFilter);
	return (
		<label className="pointer-events-auto m-3 flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-3 font-semibold text-emerald-900 shadow-md">
			<input
				type="checkbox"
				checked={checked}
				onChange={() => dispatch(setTagVisible(...jarTag, !checked))}
			/>
			Borrow a jar
		</label>
	);
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			shops: placesLayer("shops", "Refill shops"),
		},
		bsView(13.9, 11, 19, [10.522, 52.265]),
	),
	...config.features({
		shops: withFilter(plain(shops), TAG_FILTER),
	}),
	...config.featureList("shops", true),
};

const options: CreateOptions = {
	components: {MapOverlayTopLeft: JarFilter},
	uiState: {list: {selectOnClick: "mainAndIcon"}},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
