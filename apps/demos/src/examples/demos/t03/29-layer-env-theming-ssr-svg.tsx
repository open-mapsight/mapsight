import {uiIconSrc} from "@mapsight/traffic-style/icon";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures, metaData} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const museums = fc([
	pt("art", 10.522, 52.271, {name: "Art museum"}),
	pt("history", 10.5316, 52.2665, {name: "City museum"}),
]);
const parks = fc([
	pt("garden", 10.5316, 52.271, {name: "Botanical garden"}),
	pt("park", 10.522, 52.2665, {name: "Riverside park"}),
]);

const themes = {Museums: "museum/#9d174d", Parks: "parkanlage/#047857"};

function themedLayer(name: keyof typeof themes) {
	return interactiveFeatures(name, true, metaData(name, null, true), {
		style: "features",
		mapsightIconId: themes[name],
	});
}

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			Museums: themedLayer("Museums"),
			Parks: themedLayer("Parks"),
		},
		bsView(15),
	),
	...config.features({Museums: plain(museums), Parks: plain(parks)}),
};

export default function CityLayers() {
	return (
		<IconMap config={baseConfig} showLayers>
			{Object.entries(themes).map(([name, id]) => {
				const icon = uiIconSrc(id, "plain");
				return (
					<span className="inline-flex items-center gap-1" key={name}>
						{icon && (
							<img
								src={icon.src}
								alt=""
								width={icon.width}
								height={icon.height}
							/>
						)}
						{name}
					</span>
				);
			})}
		</IconMap>
	);
}
