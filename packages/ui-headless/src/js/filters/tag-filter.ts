import {z} from "zod";

import type {FilterFunction} from "@mapsight/core/lib/filter/types";

import getPath from "../helpers/get-path";
import type {MapsightUiFeature, MapsightUiFeatureProperties} from "../types";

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

type TaggedFeature = {
	properties?: Pick<MapsightUiFeatureProperties, "tagGroups"> | null;
};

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
	const result: Record<string, true | string[]> = {};
	if (visibleTags) {
		Object.keys(visibleTags).forEach((group) => {
			const tags = getVisibleTagsForGroup(visibleTags, group);
			if (tags.length) {
				result[group] = tags;
			}
		});
	}
	if (visibleTagGroups) {
		Object.keys(visibleTagGroups).forEach((group) => {
			const isActive = !!visibleTagGroups[group];

			if (isActive) {
				result[group] = result[group] || true;
			}
		});
	}

	return Object.entries(result).map(([group, tags]) => ({group, tags}));
}

function getVisibleTagsForGroup(visibleTags: VisibleTags, tagGroup: string) {
	return Object.keys(visibleTags[tagGroup]!).filter(
		(tag) => visibleTags[tagGroup]![tag] === true,
	);
}

function isFeatureMatchingFilter(
	feature: TaggedFeature,
	group: string,
	visibleTags: true | Array<string>,
): boolean {
	const featureData = feature.properties?.tagGroups?.[group];
	if (!featureData) {
		return false;
	}

	const {andJunction, tags} = featureData;
	if (visibleTags === true) {
		return !!tags.length;
	}

	return visibleTags[andJunction === true ? "every" : "some"](
		(tag: string) => tags.indexOf(tag) > -1,
	);
}

/**
 * Counts per tag how many features the filter leaves if that tag is chosen in
 * addition to the current choice. Tags that lead to no feature have the count 0.
 *
 * Another tag of a group whose tags are alternatives adds features, so the
 * choice in the tag's own group only counts for features with `andJunction`.
 */
export function countMatchingFeaturesPerTag(
	features: ReadonlyArray<TaggedFeature>,
	visibleTags?: VisibleTags | null,
	visibleTagGroups?: Record<string, boolean> | null,
): Record<string, Record<string, number>> {
	const filters = transformTagMapsToArrays(visibleTags, visibleTagGroups);
	// Without prototypes: group and tag names come from the data.
	const result = Object.create(null) as Record<
		string,
		Record<string, number>
	>;

	for (const feature of features) {
		const failing = filters.filter(
			({group, tags}) => !isFeatureMatchingFilter(feature, group, tags),
		);

		for (const [group, data] of Object.entries(
			feature.properties?.tagGroups ?? {},
		)) {
			const matches =
				failing.length === 0 ||
				(failing.length === 1 &&
					failing[0]?.group === group &&
					data?.andJunction !== true);
			const counts = (result[group] ??= Object.create(null) as Record<
				string,
				number
			>);
			for (const tag of data?.tags ?? []) {
				counts[tag] = (counts[tag] ?? 0) + (matches ? 1 : 0);
			}
		}
	}

	return result;
}
