import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import EditorMixin, {
	type EditorMixinOptions,
} from "@mapsight/core/mixins/EditorMixin";
import type {Definition} from "@mapsight/core/ol-proxy";
import DrawInteraction from "@mapsight/core/ol-proxy/definitions/interaction/DrawInteraction";
import ModifyInteraction from "@mapsight/core/ol-proxy/definitions/interaction/ModifyInteraction";
import TranslateInteraction from "@mapsight/core/ol-proxy/definitions/interaction/TranslateInteraction";

// EditorMixin names its layer, interactions and feature source after the editor.
export const sourceId = "sketch_featureSource";
export const sketch = createFilteredFeatureSourceSelector(
	"featureSources",
	sourceId,
);

export function editorOptions(
	options: Partial<EditorMixinOptions>,
): CreateOptions {
	const dependencies = [
		DrawInteraction,
		ModifyInteraction,
		TranslateInteraction,
	] as Definition[];
	return {
		lang: "en",
		imagesUrl: "/img/",
		uiState: {searchInMap: false, map: {show: true}, list: {show: false}},
		plugins: [
			...createDefaultPlugins({olProxy: {dependencies}}),
			[
				"sketch",
				{
					afterCreate({store}) {
						if (store) new EditorMixin(store, "sketch", options);
					},
				},
			],
		],
	};
}
