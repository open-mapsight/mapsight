import {
	defaultProjections,
	map as headlessMap,
} from "@mapsight/ui-headless/config";

import type {FeatureInteractions} from "@mapsight/core/lib/map/lib/WithFeatureInteractions";
import type {LayerDefinition} from "@mapsight/core/lib/map/lib/WithLayers";
import type {Options} from "@mapsight/core/lib/map/types";

import {MAP} from "./constants/controllers";
import createFeatureInteractions from "./map/featureInteractions";
import mapInteractions from "./map/interactions";

export type {
	Coordinate,
	Extent,
	MapsightSiteConfig,
	ProjectionLike,
} from "@mapsight/ui-headless/config";
export {
	defaultProjections,
	defaultTopOffsetForView,
	featureList,
	features,
	getSiteConfig,
	mapView,
	mapViewCenter,
	mapViewExtent,
	setSiteConfig,
	siteConfig,
	timeFilter,
} from "@mapsight/ui-headless/config";

/**
 * Map slice of a Mapsight config with the OpenLayers pointer interactions,
 * feature interactions and drag tolerance the default UI uses.
 */
export function map(
	layers: Record<string, LayerDefinition>,
	view: Options,
	projections = defaultProjections,
	visible = false,
	featureInteractions: FeatureInteractions = createFeatureInteractions(),
) {
	const config = headlessMap(layers, view, projections, visible);
	return {
		...config,
		[MAP]: {
			...config[MAP],
			moveTolerance: 2,
			interactions: mapInteractions,
			featureInteractions: featureInteractions,
		},
	};
}
