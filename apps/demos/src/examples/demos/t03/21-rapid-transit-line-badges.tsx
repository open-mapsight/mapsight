import MapsightIcon from "@mapsight/ui/components/mapsight-icon/mapsight-icon";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const lines = [
	["U1", "#1d4ed8", "Rathaus", 10.5225, 52.271, 3],
	["U4", "#facc15", "Schloss", 10.5308, 52.2658, 5],
	["S9", "#047857", "Stadtpark", 10.5313, 52.2722, 2],
	["M2", "#be123c", "Kohlmarkt", 10.5237, 52.2671, 1],
] as const;

const stops = lines.map(([line, color, name, lon, lat, minutes]) =>
	pt(line, lon, lat, {
		name: `${line} · ${name}`,
		mapsightIconId: `${line}/${color}`,
		markerCaption: `${minutes} min`,
		description: `Next departure in ${minutes} min.`,
	}),
);

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), stops: interactiveFeatures("stops", true)},
		bsView(15),
	),
	...config.features({stops: plain(fc(stops))}),
};

export default function TransitBadges() {
	return (
		<IconMap config={baseConfig}>
			{lines.map(([line, color, name]) => (
				<span key={line} className="inline-flex items-center gap-1">
					<MapsightIcon id={`${line}/${color}`} height={27} />
					{name}
				</span>
			))}
		</IconMap>
	);
}
