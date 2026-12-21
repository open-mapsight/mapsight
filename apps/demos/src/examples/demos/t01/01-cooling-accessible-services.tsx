import PlaceActions, {
	type FeaturePlaceActionsProps,
} from "@mapsight/ui/components/place-actions";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const coolingSpots = fc([
	pt("tap", 10.5236, 52.2647, {
		name: "Burgplatz fountain",
		mapsightIconId: "fa-glass-water-droplet/#0369a1",
		description: "Two spout heights and a level approach from the square.",
	}),
	pt("atrium", 10.5282, 52.2634, {
		name: "Palace atrium",
		mapsightIconId: "fa-snowflake/#0e7490",
		description: "Take the lift to the cool reading room above the arcade.",
	}),
	pt("shade", 10.5174, 52.2692, {
		name: "Inselwall shade garden",
		mapsightIconId: "fa-tree/#047857",
		description: "A paved path leads to benches under the beech trees.",
	}),
	pt("restroom", 10.5329, 52.2668, {
		name: "Theaterpark rest stop",
		mapsightIconId: "fa-restroom+fa-wheelchair/#4338ca",
		description:
			"A step-free restroom and bottle filler beside the park gate.",
	}),
]);

function CoolingActions({feature}: FeaturePlaceActionsProps) {
	return (
		<PlaceActions.Root feature={feature} config={{copyCoords: true}}>
			<PlaceActions.Share label="Share" />
			<PlaceActions.CopyCoords label="Copy coordinates" />
			<PlaceActions.ShowOnMap label="Show on map" />
		</PlaceActions.Root>
	);
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			cooling: placesLayer("cooling", "Cooling spots"),
		},
		bsView(14.5, 11, 19, [10.5252, 52.2658]),
	),
	...config.features({cooling: plain(coolingSpots)}),
	...config.featureList("cooling", true),
};

const options: CreateOptions = {
	components: {FeaturePlaceActions: CoolingActions},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
