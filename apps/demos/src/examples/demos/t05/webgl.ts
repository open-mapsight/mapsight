import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
} from "@mapsight/ui/config/constants/controllers";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import WebGLVectorLayer from "@mapsight/core/ol-proxy/definitions/layer/WebGLVectorLayer";

export const webglOptions = {
	lang: "en",
	plugins: createDefaultPlugins({
		olProxy: {dependencies: [WebGLVectorLayer]},
	}),
	uiState: {map: {show: true}},
};

export function vectorSource(featureSourceId: string) {
	return {
		type: "VectorFeatureSource",
		options: {
			featureSourceId,
			featureSourcesControllerName: FEATURE_SOURCES,
			featureSelectionsControllerName: FEATURE_SELECTIONS,
			canCluster: false,
			canAnimate: false,
			useSelectionOverlay: false,
		},
	};
}

// A repeatable distribution of points for both renderers.
export function seededRandom(seed: number) {
	return () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 0x100000000;
	};
}
