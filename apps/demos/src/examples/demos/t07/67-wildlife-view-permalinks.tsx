import {type ReactElement, useEffect, useState} from "react";

import App from "@mapsight/ui/components/app";
import AppContext from "@mapsight/ui/components/helping/app-context";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {features, metaData} from "@mapsight/ui/config/map/layers";
import {validateMapsightConfig} from "@mapsight/ui/config/schema/validate";
import {create} from "@mapsight/ui/index";
import createViewPermalinkPlugin from "@mapsight/ui/plugins/browser/view-permalink";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			birds: features(
				"birds",
				true,
				false,
				metaData("Bird hides", null, true),
			),
			frogs: features(
				"frogs",
				true,
				false,
				metaData("Frog ponds", null, true),
			),
		},
		bsView(14, 11, 18, [10.526, 52.264]),
	),
	...config.features({
		birds: plain(
			fc([
				pt("elm", 10.518, 52.271, {
					markerCaption: "Elm hide",
					mapsightIconId: "fa-crow/#4338ca",
				}),
				pt("ash", 10.524, 52.273, {
					markerCaption: "Ash hide",
					mapsightIconId: "fa-crow/#4338ca",
				}),
			]),
		),
		frogs: plain(
			fc([
				pt("reed", 10.524, 52.255, {
					markerCaption: "Reed pond",
					mapsightIconId: "fa-frog/#047857",
				}),
				pt("lily", 10.53, 52.257, {
					markerCaption: "Lily pond",
					mapsightIconId: "fa-frog/#047857",
				}),
			]),
		),
	}),
};

const bookmarks = [
	["Both habitats", "#map=14/52.264/10.526&layers=birds,frogs"],
	["Bird hides", "#map=16/52.272/10.521&layers=birds"],
	["Frog ponds", "#map=16/52.256/10.527&layers=frogs"],
];

export default function WildlifePermalinkDemo() {
	const [map, setMap] = useState<ReactElement>();
	useEffect(() => {
		const permalink = createViewPermalinkPlugin({
			trackedLayers: ["birds", "frogs"],
		});
		const ui = create(
			null,
			examplesStyle,
			validateMapsightConfig(baseMapsightConfig),
			{
				imagesUrl: "/img/",
				lang: "en",
				plugins: [...createMapPlugins(), ["permalink", permalink]],
				uiState: {
					view: "desktop",
					map: {show: true},
					searchInMap: false,
					pageTitle: {show: false},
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
		<>
			<nav
				aria-label="Habitat bookmarks"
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
					Pan or zoom, then copy the page address.
				</span>
			</nav>
			{map}
		</>
	);
}
