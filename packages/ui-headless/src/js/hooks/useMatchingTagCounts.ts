import {useMemo} from "react";
import {useSelector} from "react-redux";

import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";

import {FEATURE_SOURCES, TAG_FILTER} from "../config/constants/controllers";
import {
	type TagFilterState,
	countMatchingFeaturesPerTag,
} from "../filters/tag-filter";

/**
 * For each tag of a feature source, the number of features left if that tag is
 * chosen in addition to the current choice. Only the tag filter counts, not
 * the list's search or other filters of the source.
 */
export default function useMatchingTagCounts(
	featureSourceId: string | undefined,
	controllerName: string = FEATURE_SOURCES,
): Record<string, Record<string, number>> {
	const features = useSelector((state: Record<string, unknown>) =>
		featureSourceId === undefined
			? undefined
			: (state[controllerName] as FeatureSourcesState | undefined)?.[
					featureSourceId
				]?.data?.features,
	);
	const visibleTags = useSelector((state: Record<string, unknown>) =>
		featureSourceId === undefined
			? undefined
			: (state[TAG_FILTER] as TagFilterState | undefined)?.visibleTags?.[
					featureSourceId
				],
	);
	const visibleTagGroups = useSelector((state: Record<string, unknown>) =>
		featureSourceId === undefined
			? undefined
			: (state[TAG_FILTER] as TagFilterState | undefined)
					?.visibleTagGroups?.[featureSourceId],
	);
	return useMemo(
		() =>
			countMatchingFeaturesPerTag(
				features ?? [],
				visibleTags,
				visibleTagGroups,
			),
		[features, visibleTags, visibleTagGroups],
	);
}
