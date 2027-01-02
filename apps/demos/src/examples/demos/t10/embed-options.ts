import createMapPlugins from "@mapsight/ui/plugins/map-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

// An article owns its URL, document title and layout. The map only needs
// the language, OpenLayers definitions and async marker rendering.
export const embedOptions: CreateOptions = {
	lang: "en",
	plugins: createMapPlugins(),
};
