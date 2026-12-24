import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions, PluginDefinition} from "@mapsight/ui/types";

export function mobileOptions(...plugins: PluginDefinition[]): CreateOptions {
	return {
		lang: "en",
		imagesUrl: "/img/",
		plugins: [...createMapPlugins(), ...plugins],
		uiState: {
			view: "mobile",
			embeddedMap: true,
			searchInMap: false,
			pageTitle: {show: false},
			map: {show: true},
		},
	};
}
