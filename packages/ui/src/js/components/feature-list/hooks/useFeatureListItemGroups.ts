import type {ElementType, ReactElement} from "react";
import {createElement, useMemo} from "react";

import {
	type MapsightUiListGroup,
	determineFeatureGroups,
} from "@mapsight/ui-headless/helpers/feature-groups";

import type {MapsightUiFeature} from "../../../types";
import FeatureListItem from "../../feature-list-item";
import type {SelectFeatureHandler} from "../../feature-list-item/types";

export type {MapsightUiListGroup};

/**
 * Always render {@link FeatureListItem}; `itemAs` is its wrapper (`as` prop).
 * Historic hosts pass link/list wrappers (e.g. StartPageItem) that expect
 * FeatureListItem to supply icon/title/`overrideListHtml` as children.
 */
const renderItems = (
	features: MapsightUiFeature[],
	as: ElementType,
	itemProps: Record<string, unknown>,
) =>
	features.map((feature) => {
		// FeatureList context uses `deselectFeature`; FeatureListItem expects `deselectFeatures`.
		const {deselectFeature, deselectFeatures, ...restItemProps} = itemProps;
		const deselectHandler = (deselectFeatures ?? deselectFeature) as
			SelectFeatureHandler | undefined;
		return createElement(FeatureListItem, {
			...restItemProps,
			key: feature.id,
			feature,
			as,
			deselectFeatures: deselectHandler,
		});
	});

export type ItemGroups = {
	groups: null | MapsightUiListGroup[];
	items: Array<Array<ReactElement>>;
};

function calcAndRenderGroupedFeatureItems(
	enableGrouping: boolean,
	features: MapsightUiFeature[],
	itemAs: ElementType,
	itemProps: Record<string, unknown>,
): ItemGroups {
	if (enableGrouping && features.length) {
		const groups = determineFeatureGroups(features);
		if (groups.length) {
			return {
				groups: groups,
				items: groups.map((group) =>
					renderItems(group.features, itemAs, itemProps),
				),
			};
		}
	}

	return {
		groups: null,
		items: features.length
			? [renderItems(features, itemAs, itemProps)]
			: [],
	};
}

export default function useFeatureListItemGroups(
	groupAs: ElementType | "auto" | null,
	features: MapsightUiFeature[],
	itemAs: ElementType,
	itemProps: Record<string, unknown>,
): ItemGroups {
	return useMemo(
		() =>
			calcAndRenderGroupedFeatureItems(
				!!groupAs,
				features,
				itemAs,
				itemProps,
			),
		[groupAs, features, itemAs, itemProps],
	);
}
