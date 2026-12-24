import {useMemo} from "react";
import {useSelector} from "react-redux";

import {FEATURE_SOURCES, TAG_FILTER} from "../config/constants/controllers";
import {countMatchingFeaturesPerTag} from "../filters/tag-filter";
import type {RootStateSlice} from "../store/selectors";
import type {MapsightUiFeature} from "../types";

/**
 * For each tag of a feature source, the number of features left if that tag is
 * chosen in addition to the current choice. Only the tag filter counts, not
 * the list's search or other filters of the source.
 */
export default function useMatchingTagCounts(
	featureSourceId = "",
	controllerName: string = FEATURE_SOURCES,
) {
	const features = useSelector(
		(state: Record<string, RootStateSlice[typeof FEATURE_SOURCES]>) =>
			state[controllerName]?.[featureSourceId]?.data?.features,
	);
	const tagFilter = useSelector((state: RootStateSlice) => state[TAG_FILTER]);
	const visibleTags = tagFilter?.visibleTags?.[featureSourceId];
	const visibleTagGroups = tagFilter?.visibleTagGroups?.[featureSourceId];

	return useMemo(
		() =>
			countMatchingFeaturesPerTag(
				(features ?? []) as MapsightUiFeature[],
				visibleTags,
				visibleTagGroups,
			),
		[features, visibleTags, visibleTagGroups],
	);
}
