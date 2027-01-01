import {TIME_FILTER} from "../../../packages/ui/dist/config/constants/controllers.js";
import {
	featureList,
	features,
	map,
} from "../../../packages/ui/dist/config/index.js";
import type {CreateOptions} from "../../../packages/ui/dist/types.js";

/** Everything that the server and the browser have to agree on. */
export const createEmbedOptions = (
	origin: string,
	createOptions: CreateOptions,
) => ({
	styleFunction: () => undefined,
	baseMapsightConfig: {
		...map({}, {center: [1_172_000, 6_845_000], zoom: 13}),
		...features({
			places: {
				type: "xhr-json" as const,
				url: `${origin}/places.geojson`,
				filters: [TIME_FILTER],
			},
		}),
		...featureList("places", true),
	},
	createOptions: {
		lang: "en",
		uiState: {
			map: {show: true},
			list: {show: true},
			timeFilter: {show: true},
			searchInMap: false,
		},
		...createOptions,
	} satisfies CreateOptions,
});
