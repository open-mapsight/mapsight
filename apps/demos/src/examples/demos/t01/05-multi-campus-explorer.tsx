import * as config from "@mapsight/ui/config";
import {plain} from "@mapsight/ui/config/feature/sources";
import type {CreateOptions} from "@mapsight/ui/types";

import {
	baseOsmLayer,
	bbox4326To3857,
	bsView,
	fc,
	pt,
} from "../../shared/geo.ts";
import {PlacesMap, placesLayer} from "./places-map.tsx";

const studySpaces = fc([
	pt("hall", 10.5316, 52.2745, {
		name: "Central reading hall",
		mapsightIconId: "bilbiothek_archiv/#1d4ed8",
		description:
			"Silent desks with power sockets below the vaulted ceiling.",
	}),
	pt("loft", 10.5258, 52.2721, {
		name: "Architecture loft",
		mapsightIconId: "hochschule/#1d4ed8",
		description: "Wide drafting tables and whiteboards for group projects.",
	}),
	pt("studio", 10.5064, 52.2634, {
		name: "Print studio",
		mapsightIconId: "theater/#be185d",
		description: "Book the risograph or use the large-format scanners.",
	}),
	pt("archive", 10.5142, 52.2672, {
		name: "Design archive",
		mapsightIconId: "bilbiothek_archiv/#be185d",
		description: "Browse the monograph collection at the window seats.",
	}),
	pt("robotics", 10.5612, 52.2842, {
		name: "Robotics workshop",
		mapsightIconId: "forschung/#0f766e",
		description: "Workbenches for prototyping and testing robots.",
	}),
	pt("commons", 10.5548, 52.2804, {
		name: "Science commons",
		mapsightIconId: "hochschule/#0f766e",
		description: "Quiet booths overlooking the research campus.",
	}),
]);

const baseConfig = {
	...config.map(
		{
			osm: baseOsmLayer(),
			spaces: placesLayer("spaces", "Study spaces"),
		},
		bsView(12.8, 11, 19, [10.534, 52.273]),
	),
	...config.features({spaces: plain(studySpaces)}),
	...config.featureList("spaces", true),
};

const options: CreateOptions = {
	uiState: {
		regions: {
			all: {
				label: "All campuses",
				bounds: bbox4326To3857([10.497, 52.256, 10.572, 52.292]),
			},
			main: {
				label: "Main",
				bounds: bbox4326To3857([10.52, 52.269, 10.538, 52.278]),
			},
			arts: {
				label: "Arts",
				bounds: bbox4326To3857([10.5, 52.26, 10.52, 52.271]),
			},
			science: {
				label: "Science",
				bounds: bbox4326To3857([10.549, 52.277, 10.568, 52.288]),
			},
		},
	},
};

export default function Demo() {
	return <PlacesMap config={baseConfig} options={options} />;
}
