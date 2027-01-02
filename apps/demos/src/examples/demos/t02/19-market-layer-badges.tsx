import LayerSwitcher from "@mapsight/ui/components/layer-switcher/index";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {LayerMap} from "./layer-map.tsx";

const early = fc([
	pt("honey", 10.522, 52.268, {name: "Forest honey"}),
	pt("bread", 10.529, 52.267, {name: "Rye bread"}),
]);
const late = fc([
	pt("tacos", 10.532, 52.271, {name: "Tacos"}),
	pt("soup", 10.525, 52.27, {name: "Pumpkin soup"}),
	pt("tea", 10.524, 52.2665, {name: "Tea house"}),
]);
const street = baseOsmLayer();
const baseMapsightConfig = {
	...config.map(
		{
			street: {
				...street,
				metaData: {...street.metaData, visibleInLayerSwitcher: false},
			},
			early: interactiveFeatures(
				"early",
				true,
				metaData("Breakfast", null, true),
				{style: "features", mapsightIconId: "B/#b45309"},
			),
			late: interactiveFeatures(
				"late",
				true,
				metaData("Supper", null, true),
				{style: "features", mapsightIconId: "S/#4338ca"},
			),
		},
		bsView(15),
	),
	...config.features({early: plain(early), late: plain(late)}),
};

function MarketShifts() {
	return (
		<div className="pointer-events-auto m-3 rounded bg-white p-2 text-sm shadow">
			<LayerSwitcher
				renderEntryEnd={(id) =>
					id === "early" ? (
						<strong className="text-amber-800">07–11</strong>
					) : (
						<strong className="text-indigo-800">17–21</strong>
					)
				}
			/>
		</div>
	);
}

export default function MarketHours() {
	return (
		<LayerMap
			config={baseMapsightConfig}
			components={{MapOverlayTopLeft: MarketShifts}}
		/>
	);
}
