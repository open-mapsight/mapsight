import {z} from "zod";

import {getGroupedTagsWithCountFromFeatures} from "@mapsight/core/lib/feature-sources/selectors";
import type {FilterFunction} from "@mapsight/core/lib/filter/types";

import getPath from "../helpers/get-path";
import type {MapsightUiFeature} from "../types";

export const tagFilterConfigSchema = z.looseObject({
	featureSourceId: z.string().optional(),
	visibleTags: z
		.record(
			z.string(),
			z.record(z.string(), z.record(z.string(), z.boolean())),
		)
		.optional(),
	visibleTagGroups: z
		.record(z.string(), z.record(z.string(), z.boolean()))
		.optional(),
});

export type TagFilterState = z.infer<typeof tagFilterConfigSchema>;

/** Tag group → tag → visible, for one feature source. */
type VisibleTags = Record<string, Record<string, boolean>>;

type CacheEntry = {
	features: Array<MapsightUiFeature>;
	filtered: Array<MapsightUiFeature>;
	visibleTags: VisibleTags;
	visibleTagGroups: Record<string, boolean>;
};

/**
 * Creates a cached tag filter function
 */
export function createTagFilterFunction(): FilterFunction {
	const cache: Record<string, CacheEntry> = {};

	return function tagFilterFunction(_features, filterState, featureSourceId) {
		// FIXME: unify types for Features in core and ui
		const features = _features as MapsightUiFeature[];

		// early return if parameters are missing
		if (!featureSourceId || !filterState || !features) {
			return features;
		}

		// show all features, if no tag is selected
		const visibleTags = getPath(filterState, [
			"visibleTags",
			featureSourceId,
		]) as VisibleTags;
		const visibleTagGroups = getPath(filterState, [
			"visibleTagGroups",
			featureSourceId,
		]) as Record<string, boolean>;
		if (!visibleTags && !visibleTagGroups) {
			return features;
		}

		let fromCache = cache[featureSourceId];

		if (
			fromCache === undefined ||
			fromCache.features !== features ||
			fromCache.visibleTags !== visibleTags ||
			fromCache.visibleTagGroups !== visibleTagGroups
		) {
			const flattenedTags = transformTagMapsToArrays(
				visibleTags,
				visibleTagGroups,
			);

			fromCache = cache[featureSourceId] = {
				// inputs:
				features: features,
				visibleTags: visibleTags,
				visibleTagGroups: visibleTagGroups,
				// output:
				filtered: features.filter((feature) =>
					flattenedTags.every(({group, tags}) =>
						isFeatureMatchingFilter(feature, group, tags),
					),
				),
			};
		}

		return fromCache?.filtered;
	};
}

/**
 * @deprecated Do not use. This uses a global cache. Use export createTagFilterFunction instead to create local function per mapsight instance!
 */
const deprecatedTagFilterFunction = createTagFilterFunction();
export default deprecatedTagFilterFunction;

function transformTagMapsToArrays(
	visibleTags: VisibleTags | null = null,
	visibleTagGroups: Record<string, boolean> | null = null,
) {
	const result = new Map<string, true | string[]>();
	if (visibleTags) {
		Object.keys(visibleTags).forEach((group) => {
			const tags = getVisibleTagsForGroup(visibleTags, group);
			if (tags.length) {
				result.set(group, tags);
			}
		});
	}
	if (visibleTagGroups) {
		Object.keys(visibleTagGroups).forEach((group) => {
			const isActive = !!visibleTagGroups[group];

			if (isActive) {
				result.set(group, result.get(group) || true);
			}
		});
	}

	return [...result].map(([group, tags]) => ({group, tags}));
}

function getVisibleTagsForGroup(visibleTags: VisibleTags, tagGroup: string) {
	return Object.keys(visibleTags[tagGroup]!).filter(
		(tag) => visibleTags[tagGroup]![tag] === true,
	);
}

/** A link can name any group, also one like "constructor". */
function getTagGroup(feature: MapsightUiFeature, group: string) {
	const tagGroups = feature.properties?.tagGroups;
	return tagGroups && Object.hasOwn(tagGroups, group)
		? tagGroups[group]
		: undefined;
}

function isFeatureMatchingFilter(
	feature: MapsightUiFeature,
	group: string,
	visibleTags: true | Array<string>,
): boolean {
	const featureData = getTagGroup(feature, group);
	if (!featureData) {
		return false;
	}

	const {andJunction, tags = []} = featureData;
	if (visibleTags === true) {
		return !!tags.length;
	}

	return visibleTags[andJunction === true ? "every" : "some"](
		(tag: string) => tags.indexOf(tag) > -1,
	);
}

/**
 * Counts like `getGroupedTagsWithCountFromFeatures`, but only the features the
 * filter leaves if a tag is chosen in addition to the current choice. Tags
 * without such features are missing.
 */
export function countMatchingFeaturesPerTag(
	features: Array<MapsightUiFeature>,
	visibleTags?: VisibleTags | null,
	visibleTagGroups?: Record<string, boolean> | null,
) {
	const filters = transformTagMapsToArrays(visibleTags, visibleTagGroups);
	const countMatching = (nextGroup?: string) =>
		getGroupedTagsWithCountFromFeatures(
			features.filter((feature) =>
				filters.every(
					({group, tags}) =>
						// A further alternative adds features to the choice.
						(group === nextGroup &&
							!getTagGroup(feature, group)?.andJunction) ||
						isFeatureMatchingFilter(feature, group, tags),
				),
			),
		);

	const countsOfChosenGroups = filters.flatMap(({group}) =>
		Object.entries(countMatching(group)).filter(([name]) => name === group),
	);
	return {
		...countMatching(),
		...Object.fromEntries(countsOfChosenGroups),
	};
}
