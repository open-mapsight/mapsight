import {useSelector} from "react-redux";

import FeatureSelectionSheet from "@mapsight/ui/components/feature-selection-sheet";
import Instance from "@mapsight/ui/components/instance";
import MainContainer from "@mapsight/ui/components/layout/main-container";
import MapRow from "@mapsight/ui/components/layout/map-row";
import AppWrapper from "@mapsight/ui/components/layout/wrapper";
import Map from "@mapsight/ui/components/map";
import MapOverlayArea from "@mapsight/ui/components/map-overlay/area";
import Attribution from "@mapsight/ui/components/map-overlay/attribution";
import MapOverlay from "@mapsight/ui/components/map-overlay/index";
import MapWrapper from "@mapsight/ui/components/map-wrapper";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import {selectedFeatureSelector} from "@mapsight/ui/store/selectors";
import type {CreateOptions} from "@mapsight/ui/types";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {examplesStyle} from "../../shared/styles.ts";

const stalls = [
	[
		"Bao",
		10.5268,
		52.2646,
		"Castle Square",
		"€7",
		"Braised pork bao with pickled radish and chilli crisp.",
		"#be123c",
	],
	[
		"Skewers",
		10.5221,
		52.2634,
		"Kohlmarkt",
		"€8",
		"Charred halloumi, pomegranate glaze and mint yogurt on warm flatbread.",
		"#b45309",
	],
	[
		"Churros",
		10.5305,
		52.2654,
		"Magniviertel",
		"€5",
		"Cinnamon churros with a dark chocolate dip and iced matcha.",
		"#0f766e",
	],
	[
		"Tacos",
		10.5194,
		52.2671,
		"Altstadtmarkt",
		"€9",
		"Two corn tortillas with crispy cod, red cabbage and mango salsa.",
		"#7c3aed",
	],
	[
		"Crêpes",
		10.5284,
		52.2615,
		"Aegidienmarkt",
		"€6",
		"Buckwheat galette with gruyère, spinach and a soft egg.",
		"#1d4ed8",
	],
] as const;

const market = fc(
	stalls.map(([id, lon, lat, square, price, dish, color]) =>
		pt(id, lon, lat, {
			name: `${id} · ${price}`,
			mapsightIconId: `fa-utensils/${color}`,
			description: `<strong>${square} · 18:00–23:00</strong><p>${dish}</p>`,
		}),
	),
);

const sources = config.features({market: plain(market)});
const baseMapsightConfig = {
	...config.map(
		{osm: baseOsmLayer(), market: interactiveFeatures("market", true)},
		bsView(15, 12, 19, [10.525, 52.2644]),
	),
	...sources,
	featureSelections: {
		...sources.featureSelections,
		select: {max: 1, features: ["Bao"]},
	},
};

const createOptions: CreateOptions = {
	imagesUrl: "/img/",
	lang: "en",
	plugins: createMapPlugins(),
	uiState: {
		view: "mobile",
		map: {show: true},
		featureSelectionInfo: {bottomSheetSnaps: [0.32, 0.55, 0.8]},
	},
};

function StallPicker() {
	const {select} = useFeatureSelection();
	const selected = useSelector(selectedFeatureSelector);
	return (
		<div className="market-stalls">
			{stalls.map(([id]) => (
				<button
					key={id}
					type="button"
					aria-pressed={selected?.id === id}
					onClick={() => select(id)}
				>
					{id}
				</button>
			))}
		</div>
	);
}

export default function NightMarketBottomSheetDemo() {
	return (
		<Instance
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={examplesStyle}
		>
			<style>{`
				.ms3-wrapper.market {height: 100%; width: 100%; max-width: 440px; margin: auto; overflow: hidden; box-shadow: 0 0 32px #4c051922}
				.market .ms3-map-wrapper {height: auto; max-height: none}
				.market .market-stalls {display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; background: #fff1f2; padding: 8px}
				.market .market-stalls button {border-radius: 20px; background: white; color: #881337; font: 600 13px/1.3 system-ui; padding: 9px 10px; cursor: pointer}
				.market .market-stalls button[aria-pressed="true"] {background: #9f1239; color: white}
				.market .market-stalls button:focus-visible {outline: 2px solid #9f1239; outline-offset: 2px}
			`}</style>
			<AppWrapper className="market">
				<MainContainer style={{height: "100%"}}>
					<StallPicker />
					<MapRow>
						<MapWrapper>
							<Map mapTitle="Night market stalls" />
							<MapOverlay>
								<MapOverlayArea position="bottom-left">
									<Attribution />
								</MapOverlayArea>
							</MapOverlay>
						</MapWrapper>
					</MapRow>
					<FeatureSelectionSheet />
				</MainContainer>
			</AppWrapper>
		</Instance>
	);
}
