import "../t01/places.css";

import {type ReactElement, useEffect, useState} from "react";

import App from "@mapsight/ui/components/app";
import AppContext from "@mapsight/ui/components/helping/app-context";
import ShareViewButton from "@mapsight/ui/components/map-overlay/share-view-button";
import * as config from "@mapsight/ui/config";
import {
	TAG_FILTER,
	plain,
	withFilter,
} from "@mapsight/ui/config/feature/sources";
import {
	features,
	interactiveFeatures,
	metaData,
} from "@mapsight/ui/config/map/layers";
import {validateMapsightConfig} from "@mapsight/ui/config/schema/validate";
import {create} from "@mapsight/ui/index";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import createViewPermalinkPlugin from "@mapsight/ui/plugins/browser/view-permalink";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const HIDE = "fa-crow/#4338ca";
const POND = "fa-frog/#047857";

const places = [
	["Elm hide", 10.518, 52.271, HIDE, ["Kingfisher", "Heron"], ["Step-free"]],
	["Ash hide", 10.524, 52.273, HIDE, ["Heron", "Owl"], []],
	["Willow hide", 10.531, 52.268, HIDE, ["Kingfisher"], ["Benches"]],
	[
		"Reed pond",
		10.524,
		52.255,
		POND,
		["Tree frog", "Heron"],
		["Step-free", "Benches"],
	],
	["Lily pond", 10.53, 52.257, POND, ["Tree frog", "Newt"], ["Benches"]],
	["Moss pond", 10.514, 52.259, POND, ["Newt"], ["Step-free"]],
] as const;

const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			places: interactiveFeatures(
				"places",
				true,
				metaData("Hides and ponds", null, true),
			),
			stops: features(
				"stops",
				true,
				false,
				metaData("Bus stops", null, true),
			),
		},
		bsView(14, 11, 18, [10.526, 52.264]),
	),
	...config.features({
		places: withFilter(
			plain(
				fc(
					places.map(([name, lon, lat, icon, species, access]) =>
						pt(name, lon, lat, {
							name,
							mapsightIconId: icon,
							listInformation: species.join(" · "),
							tagGroups: {
								Species: {tags: species},
								// Both must apply to a place.
								Access: {andJunction: true, tags: access},
							},
						}),
					),
				),
			),
			TAG_FILTER,
		),
		stops: plain(
			fc([
				pt("north", 10.521, 52.2665, {
					mapsightIconId: "fa-bus/#475569",
				}),
				pt("south", 10.527, 52.2605, {
					mapsightIconId: "fa-bus/#475569",
				}),
			]),
		),
	}),
	...config.featureList("places", true),
};

const bookmarks = [
	["Whole reserve", "#map=14/52.264/10.526&layers=places,stops"],
	["Herons", "#map=14/52.264/10.522&layers=places&tags=Species:Heron"],
	[
		"Step-free ponds with frogs",
		"#map=15/52.256/10.527&layers=places,stops&tags=Access:Step-free;Species:Tree+frog",
	],
	["Search for “hide”", "#map=15/52.27/10.524&layers=places&search=hide"],
];

export default function WildlifePermalinkDemo() {
	const [map, setMap] = useState<ReactElement>();
	useEffect(() => {
		const permalink = createViewPermalinkPlugin({
			trackedLayers: ["places", "stops"],
			tagFilterParameter: "tags",
			listQueryParameter: "search",
		});
		const ui = create(
			null,
			examplesStyle,
			validateMapsightConfig(baseMapsightConfig),
			{
				imagesUrl: "/img/",
				lang: "en",
				plugins: [...createDefaultPlugins(), ["permalink", permalink]],
				components: {MapOverlayTopLeft: () => <ShareViewButton />},
				uiState: {
					map: {show: true},
					searchInMap: false,
					pageTitle: {show: false},
					tagSwitcher: {
						show: true,
						featureSourceId: "places",
						display: "chips",
					},
					list: {
						show: true,
						sortControl: false,
						showActiveFilter: true,
					},
				},
				renderer: (_, props) =>
					setMap(
						<AppContext {...props}>
							<App />
						</AppContext>,
					),
			},
		);
		ui.render?.({});
		return () => permalink.destroy();
	}, []);

	return (
		<div className="t01-places">
			<nav
				aria-label="Wildlife bookmarks"
				className="flex flex-wrap items-center gap-2 bg-emerald-950 px-4 py-3 text-sm text-white"
			>
				<strong className="mr-2">Field notes</strong>
				{bookmarks.map(([label, hash]) => (
					<a
						key={hash}
						href={hash}
						className="rounded-full bg-emerald-100 px-3 py-1.5 font-semibold text-emerald-950 hover:bg-white"
					>
						{label}
					</a>
				))}
				<span className="ml-auto text-emerald-100">
					Move the map or choose tags, then share the view.
				</span>
			</nav>
			{map}
		</div>
	);
}
