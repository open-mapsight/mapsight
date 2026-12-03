import VectorFeatureSource from "@/lib/map/lib/VectorFeatureSource/VectorFeatureSource";
import type {Definition} from "@/ol-proxy";
import {OPTION_SET} from "@/ol-proxy";

type Ctor = typeof VectorFeatureSource;

export default {
	type: "VectorFeatureSource",
	Constructor: VectorFeatureSource,
	optionMap: {
		overlaps: OPTION_SET,
		useSpatialIndex: OPTION_SET,
		wrapX: OPTION_SET,
		extent: OPTION_SET,
		active: "setActive",
		attributions: "setAttributions",
		projection: "setProjection",
		featureSelections: "setFeatureSelections",
		keepFeaturesInViewSelections: "setKeepFeaturesInViewSelections",
		keepFeaturesInViewOptions: "setKeepFeaturesInViewOptions",
		keepAllFeaturesInView: "setKeepAllFeaturesInView",
		fitFeaturesInViewSelections: "setFitFeaturesInViewSelections",
		fitFeaturesInViewOptions: "setFitFeaturesInViewOptions",
		fitAllFeaturesInView: "setFitAllFeaturesInView",
		centerFeaturesInViewSelections: "setCenterFeaturesInViewSelections",
		centerFeaturesInViewOptions: "setCenterFeaturesInViewOptions",
		centerAllFeaturesInView: "setCenterAllFeaturesInView",
		clusterFeatures: "setClusterFeatures",
		clusterFeaturesOptions: "setClusterFeaturesOptions",
		// Options are applied in this order. Connecting to the feature source
		// and the selections refreshes the source synchronously, which can
		// cluster features and animate the map, so connect only after every
		// option above has been applied.
		featureSourcesControllerName: "setFeatureSourcesControllerName",
		featureSourceId: "setFeatureSourceId",
		featureSelectionsControllerName: "setFeatureSelectionsControllerName",
	},
	initialOptionMap: {
		canAnimate: true,
		canCluster: true,
		useSelectionOverlay: true,
	},
} satisfies Definition<Ctor>;
