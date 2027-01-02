import "@mapsight/traffic-style/pictograms-fontawesome";

import MapsightIcon from "@mapsight/ui/components/mapsight-icon/mapsight-icon";
import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

import {baseOsmLayer, bsView, fc, pt} from "../../shared/geo.ts";
import {IconMap} from "./icon-map.tsx";

const amenities = [
	["fa-restroom/#334155", "Restrooms", 10.522, 52.271, "Market hall"],
	[
		"fa-wheelchair/#0369a1",
		"Step-free entrance",
		10.5316,
		52.271,
		"Courtyard",
	],
	[
		"fa-restroom+fa-wheelchair/#0f766e",
		"Accessible restrooms",
		10.5268,
		52.2666,
		"Palace arcade",
	],
] as const;

const services = amenities.map(([mapsightIconId, name, lon, lat, site]) =>
	pt(site, lon, lat, {
		name,
		mapsightIconId,
		markerCaption: site,
		description: site,
	}),
);

const baseConfig = {
	...config.map(
		{osm: baseOsmLayer(), services: interactiveFeatures("services", true)},
		bsView(15),
	),
	...config.features({services: plain(fc(services))}),
};

export default function AccessibleRestrooms() {
	return (
		<IconMap config={baseConfig}>
			{amenities.map(([id, name]) => (
				<span className="inline-flex items-center gap-1" key={id}>
					<MapsightIcon id={id} height={34} />
					{name}
				</span>
			))}
		</IconMap>
	);
}
