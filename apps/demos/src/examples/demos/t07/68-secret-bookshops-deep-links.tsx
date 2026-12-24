import "./panel.css";

import {type ReactElement, useEffect, useState} from "react";
import {useSelector} from "react-redux";

import App from "@mapsight/ui/components/app";
import FeatureSelectButton from "@mapsight/ui/components/feature-select-button";
import AppContext from "@mapsight/ui/components/helping/app-context";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import {validateMapsightConfig} from "@mapsight/ui/config/schema/validate";
import {create} from "@mapsight/ui/index";
import createFeatureDeepLinkPlugin from "@mapsight/ui/plugins/browser/feature-deep-link";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";
import type {MapsightUiRendererProps} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const shops = [
	[
		"ink",
		"Ink & Ivy",
		10.521,
		52.267,
		"Pick up a seed packet with every botanical field guide.",
		"#047857",
	],
	[
		"verso",
		"Verso",
		10.529,
		52.263,
		"Find tiny poetry editions in the drawers of an old typesetting cabinet.",
		"#be123c",
	],
	[
		"orbit",
		"Orbit",
		10.534,
		52.269,
		"Head upstairs for second-hand star charts and science fiction.",
		"#4338ca",
	],
] as const;

const books = fc(
	shops.map(([id, name, lon, lat, description, color]) =>
		pt(id, lon, lat, {
			name,
			description,
			mapsightIconId: `${name[0]}/${color}`,
			markerCaption: name,
		}),
	),
);

const baseMapsightConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			books: interactiveFeatures("books", true, {}, "features", {
				fitFeaturesInViewSelections: ["select"],
				fitFeaturesInViewOptions: {
					duration: 350,
					maxZoom: 16,
					skipIfInView: false,
				},
			}),
		},
		bsView(15, 11, 18, [10.527, 52.266]),
	),
	...config.features({books: plain(books)}),
};

function Bookmarks() {
	const selected = useSelector(selectedFeatureSelector);
	return (
		<div className="flex flex-wrap items-center gap-2 bg-amber-50 px-4 py-3 text-sm text-amber-950">
			<strong className="mr-2">Bookseller bookmarks</strong>
			{shops.map(([id, name]) => {
				const href = `?feature=${id}`;
				return (
					<FeatureSelectButton
						key={id}
						featureId={id}
						permanentLink={href}
						isSelected={selected?.id === id}
						deselectOnClick={false}
						className="rounded-full border border-amber-300 bg-white px-3 py-1.5 font-semibold aria-pressed:bg-amber-950 aria-pressed:text-white"
						onSelect={() =>
							history.pushState(
								{...history.state, featureId: id},
								"",
								href,
							)
						}
					>
						{name}
					</FeatureSelectButton>
				);
			})}
			<span className="ml-auto">
				Try Back and Forward after choosing two shops.
			</span>
		</div>
	);
}

export default function BookshopLinksDemo() {
	const [app, setApp] = useState<ReactElement>();
	useEffect(() => {
		const links = createFeatureDeepLinkPlugin({
			autoRemoveParameters: false,
			clearMissingParameters: [],
		});
		const ui = create(
			null,
			examplesStyle,
			validateMapsightConfig(baseMapsightConfig),
			{
				imagesUrl: "/img/",
				lang: "en",
				plugins: [...createMapPlugins(), ["featureDeepLink", links]],
				uiState: {
					view: "desktop",
					map: {show: true},
					searchInMap: false,
					pageTitle: {show: false},
				},
				renderer: (_, props: MapsightUiRendererProps) =>
					setApp(
						<AppContext {...props} onCommit={props.deferCommit?.()}>
							<Bookmarks />
							<div className="t07-places">
								<App />
							</div>
						</AppContext>,
					),
			},
		);
		ui.render?.({});
		return () => links.destroy();
	}, []);
	return app;
}
