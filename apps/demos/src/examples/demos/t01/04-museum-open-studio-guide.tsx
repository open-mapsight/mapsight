import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, htmlDataUrl, pt} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const programme = [
	[
		"18:00",
		10.5165,
		52.2648,
		"Ink & Oak",
		"Print a two-colour postcard on a hand press.",
	],
	[
		"18:45",
		10.5211,
		52.259,
		"Slip House",
		"Try slip decoration on a freshly thrown bowl.",
	],
	[
		"19:30",
		10.5321,
		52.2618,
		"Tape Loop",
		"Build a soundscape from recordings of the Oker.",
	],
	[
		"20:15",
		10.5272,
		52.2678,
		"Silver Room",
		"Watch a portrait appear in a darkroom tray.",
	],
	[
		"21:00",
		10.5182,
		52.2728,
		"The Loom",
		"Weave a stripe into a neighbourhood tapestry.",
	],
	[
		"21:45",
		10.511,
		52.2685,
		"Lightwell",
		"Cast moving shadows across the courtyard wall.",
	],
] as const;

const venues = fc(
	programme.map(([time, lon, lat, name, workshop], index) =>
		pt(`studio-${index + 1}`, lon, lat, {
			name,
			mapsightIconId: `${index + 1}/#7e22ce`,
			listInformation: time,
			// In production, supply a URL that returns a trusted HTML fragment.
			detailsUrl: htmlDataUrl(
				`<p><strong>${time} · Drop-in workshop</strong></p><p>${workshop}</p>`,
			),
		}),
	),
);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			venues: placesLayer("venues", "Open studios"),
		},
		bsView(14, 11, 19, [10.522, 52.265]),
	),
	...config.features({venues: plain(venues)}),
	...config.featureList("venues", true),
};

const options: CreateOptions = {
	uiState: {list: {paginationControl: true, itemsPerPage: 3}},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
