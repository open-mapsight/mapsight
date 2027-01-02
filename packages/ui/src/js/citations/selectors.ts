import {createSelector} from "@reduxjs/toolkit";

import type {ListState} from "@mapsight/core/lib/list/types";

import {
	FEATURE_LIST,
	FEATURE_SOURCES,
	MAP,
} from "../config/constants/controllers";
import type {RootStateSlice} from "../store/selectors";
import {collectCitationIconIds} from "./collect-icon-ids";

/** `Attribution` also renders standalone, so no slice is certain to be there. */
type CitationsState = Partial<RootStateSlice> & {
	[FEATURE_LIST]?: ListState;
};

export const citationIconIdsFromStateSelector = createSelector(
	(state: CitationsState) => state[MAP]?.visibleLayers,
	(state: CitationsState) => state[MAP]?.layers,
	(state: CitationsState) => state[FEATURE_LIST]?.featureSource,
	(state: CitationsState) => state[FEATURE_SOURCES],
	(state: CitationsState) => state.app?.searchResult?.data?.features,
	(
		visibleLayerIds,
		layers,
		listFeatureSourceId,
		featureSources,
		searchResultFeatures,
	) =>
		collectCitationIconIds({
			visibleLayerIds,
			layers,
			listFeatureSourceId,
			featureSources,
			searchResultFeatures: searchResultFeatures?.filter(
				(feature): feature is NonNullable<typeof feature> =>
					feature != null,
			),
		}),
);
