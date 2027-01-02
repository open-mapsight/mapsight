import DesktopViewToggleButton from "@mapsight/ui/components/view-toggle-button/desktop-button";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {PlacesMap} from "./places-map.tsx";

const gigs = fc([
	pt("loft", 10.522, 52.269, {
		name: "Loft jazz · 19:00",
		description: "An acoustic trio on the top floor.",
		mapsightIconId: "J/#7c3aed",
	}),
	pt("cellar", 10.529, 52.265, {
		name: "Cellar swing · 21:30",
		description: "Big band night under the old town.",
		mapsightIconId: "J/#7c3aed",
	}),
]);
const eats = fc([
	pt("oven", 10.524, 52.267, {
		name: "Night oven · Pizza",
		description: "Sourdough slices at the courtyard window.",
		mapsightIconId: "E/#c2410c",
	}),
	pt("kitchen", 10.532, 52.27, {
		name: "Corner kitchen · Noodles",
		description: "Hand-pulled noodles until midnight.",
		mapsightIconId: "E/#c2410c",
	}),
]);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			gigs: interactiveFeatures(
				"gigs",
				true,
				metaData("Jazz gigs", null, false, true),
			),
			eats: interactiveFeatures(
				"eats",
				true,
				metaData("Late eats", null, false, true),
			),
		},
		bsView(15),
	),
	...config.features({gigs: plain(gigs), eats: plain(eats)}),
	...config.featureList("gigs", true),
};

export default function GigNight() {
	return (
		<PlacesMap
			config={baseConfig}
			options={{
				components: {MapOverlayTopRight: DesktopViewToggleButton},
				uiState: {
					layerSwitcher: {
						show: {external: true},
						external: {grouped: false, setFeatureSourceId: true},
					},
				},
			}}
		>
			<p className="bg-violet-50 px-4 py-2 text-sm text-violet-950">
				Choose a layer name to browse it. Use its checkbox to hide the
				markers.
			</p>
		</PlacesMap>
	);
}
