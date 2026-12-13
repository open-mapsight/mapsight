import type {FeatureCollection} from "geojson";

import type {Feature} from "@mapsight/core/types";

export const featureIdProperty = "__mapsight_id";
export function dataFor(features: readonly Feature[]): FeatureCollection {
	return {
		type: "FeatureCollection",
		features: features
			.filter((feature) => feature.geometry)
			.map((feature) => ({
				...feature,
				properties: {
					...feature.properties,
					[featureIdProperty]: String(feature.id),
				},
			})),
	};
}
