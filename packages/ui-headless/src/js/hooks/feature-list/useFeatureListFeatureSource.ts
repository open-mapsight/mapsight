import {useMemo} from "react";
import {useSelector} from "react-redux";

import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";
import {runWithFilterRegistry} from "@mapsight/core/lib/filter/selectors";

import {
	FEATURE_LIST,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import {useMapsightRuntimeScope} from "../../runtime/react";
import {
	type RootStateSlice,
	createFeatureSourceSelector,
} from "../../store/selectors";

// TODO: type out feature source state (probably in @mapsight/core)
/**
 * @param {string} listControllerName listControllerName
 * @param {string} featureSourcesControllerName controller with the sources of the list
 * @returns {{featureSource: object, featureSourceId: string}} featureSource
 */
export default function useFeatureListFeatureSource(
	listControllerName = FEATURE_LIST,
	featureSourcesControllerName = FEATURE_SOURCES,
): {featureSourceId?: string; featureSource?: FeatureSourceState} {
	const scope = useMapsightRuntimeScope();
	const filterRegistry = scope?.filterRegistry;
	const baseSelector = useMemo(
		() =>
			createFeatureSourceSelector(
				listControllerName,
				featureSourcesControllerName,
			),
		[listControllerName, featureSourcesControllerName],
	);
	const selector = useMemo(() => {
		if (!filterRegistry) {
			return baseSelector;
		}
		return (state: RootStateSlice) =>
			runWithFilterRegistry(filterRegistry, () => baseSelector(state));
	}, [baseSelector, filterRegistry]);
	return useSelector(selector);
}
