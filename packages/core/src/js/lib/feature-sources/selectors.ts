import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";

import type {
	FeatureSourceData,
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import {applyFilters, getActiveFilterRegistry} from "@/lib/filter/selectors";
import type {FilterRegistry} from "@/lib/filter/types";
import type {Feature, FeatureId, State} from "@/types";

import shallowEqualRecords from "../../internal/shallowEqualRecords";

export type FeatureSourceStatus =
	typeof STATUS_OK | typeof STATUS_LOADING | typeof STATUS_ERROR;

export const STATUS_OK = "ok";
export const STATUS_LOADING = "loading";
export const STATUS_ERROR = "error";

export const ERROR = "error";
export const ERROR_PENDING = "errorPending";
export const ERROR_COLD_CACHE = "errorColdCache";

export const getSourceFilters = (source: FeatureSourceState) =>
	source.filters ?? [];
export const getAllFeatures = (source: FeatureSourceState) =>
	source.data?.features ?? [];

export const getSourceData = (source: FeatureSourceState): FeatureSourceData =>
	source.data || {};
export const getSourceDataHistory = (source: FeatureSourceState) =>
	source.dataHistory || {past: [], future: []};

function getFeatureIds(features: Feature[]) {
	return features.map((feature) => feature.id);
}

function getFeaturesById(features: Feature[]) {
	const featuresById = Object.create(null) as Record<FeatureId, Feature>;
	for (const feature of features) {
		featuresById[feature.id] ??= feature;
	}
	return Object.keys(featuresById).length ? featuresById : undefined;
}

function sameFilterNameOrder(left?: Array<string>, right?: Array<string>) {
	if (left === right) {
		return true;
	}
	if (!left || !right || left.length !== right.length) {
		return false;
	}
	return left.every((name, index) => name === right[index]);
}

export const canUndo = (source: FeatureSourceState) =>
	!!(source.dataHistory?.past && source.dataHistory.past.length > 0);
export const canRedo = (source: FeatureSourceState) =>
	!!(source.dataHistory?.future && source.dataHistory.future.length > 0);

/**
 * Whether the source data was changed locally, for example by adding, updating
 * or removing features, after it was loaded.
 *
 * The controller records the cause of each data write in `lastActionType`:
 * `null` for untouched data, `"DATA_LOADED"` for data that was loaded or
 * pushed in as a whole, and the action name for any edit. Undo and redo restore
 * the value of the state they return to, so undoing every edit reports `false`
 * again (only if `enableHistory` is set). The flag stays `true` while a reload
 * is in flight and until it succeeds; a failed reload keeps the edited data.
 */
export const hasFeatureSourceLocalEdits = (source: FeatureSourceState) =>
	source.lastActionType != null && source.lastActionType !== "DATA_LOADED";

/**
 * Whether the source contains a feature with the given id. Checks the `ids`
 * index of the given state, so a filtered source only reports its visible
 * features. A source without an index, for example one built with
 * {@link mapFeaturesToFeatureSource}, is checked through its features.
 */
export const hasFeatureSourceFeatureId = (
	source: FeatureSourceState,
	featureId: FeatureId,
) =>
	source.ids
		? source.ids.includes(featureId)
		: getAllFeatures(source).some((feature) => feature.id === featureId);

export const hasFeatureSourceLoadError = (
	featureSource: FeatureSourceState | undefined,
) => featureSource?.error != null;

export const getFeatureSourceStatus = (featureSource: FeatureSourceState) => {
	if (featureSource) {
		return hasFeatureSourceLoadError(featureSource)
			? STATUS_ERROR
			: featureSource.isLoading
				? STATUS_LOADING
				: STATUS_OK;
	}

	return null;
};

export const findFeatureSourceIdForFeatureId = (
	sources: FeatureSourcesState,
	featureId: FeatureId,
	options?: {skipIds?: Iterable<string>},
): string | null => {
	if (!featureId) {
		return null;
	}

	const skip = options?.skipIds ? new Set(options.skipIds) : null;
	let combinedId: string | null = null;

	for (const [id, source] of Object.entries(sources)) {
		if (skip?.has(id)) {
			continue;
		}
		if (!source?.ids?.includes(featureId)) {
			continue;
		}
		if (source.type === "combined") {
			combinedId ??= id;
			continue;
		}
		return id;
	}

	return combinedId;
};

export const findFeatureSourceForFeatureId = (
	sources: FeatureSourcesState,
	featureId: FeatureId,
): undefined | FeatureSourceState => {
	const sourceId = findFeatureSourceIdForFeatureId(sources, featureId);
	return sourceId ? sources[sourceId] : undefined;
};

export const findFeatureInFeatureSourcesById = (
	sources: FeatureSourcesState,
	featureId: FeatureId,
) => {
	if (!featureId) {
		return null;
	}

	const source = findFeatureSourceForFeatureId(sources, featureId);
	if (!source) {
		return null;
	}

	const sourceFeatures = getAllFeatures(source);
	if (!sourceFeatures || !sourceFeatures.length) {
		return null;
	}

	return source.featuresById?.[featureId] ?? null;
};

export const getRefreshPaused = (source: FeatureSourceState) =>
	!!source.refreshPaused;

export const getFeatureSourceError = (featureSource: FeatureSourceState) =>
	featureSource.error;

function createUnfilteredFeatureSourceSelector(
	featureSourcesControllerName: string,
	featureSourceId: string,
) {
	return (state: State) =>
		(
			state[featureSourcesControllerName] as
				undefined | FeatureSourcesState
		)?.[featureSourceId];
}

function createUnfilteredFeaturesSelector(
	featureSourcesControllerName: string,
	featureSourceId: string,
) {
	return (state: State) =>
		(
			state[featureSourcesControllerName] as
				undefined | FeatureSourcesState
		)?.[featureSourceId]?.data?.features || [];
}

type FilteredFeatureSourceSelectorCache = {
	source?: FeatureSourceState;
	filterNames?: Array<string>;
	filters?: Record<string, string>;
	featuresKey?: string;
	state?: FeatureSourceState;
	/** Filter registry the cached `state` was filtered with. */
	registry?: FilterRegistry;
	/** `registry.getVersion()` at the time `state` was filtered. */
	registryVersion?: number;
};

const EMPTY_FILTERS: Record<string, string> = {};

export function createFilteredFeatureSourceSelector(
	featureSourcesControllerName: string,
	featureSourceId: string,
	targetControllerName?: string,
) {
	const featureSourceSelector = createUnfilteredFeatureSourceSelector(
		featureSourcesControllerName,
		featureSourceId,
	);
	let filtersSelector: Selector<State, Record<string, string>> = () =>
		EMPTY_FILTERS;

	// internal state holding
	const cache: FilteredFeatureSourceSelectorCache = {};

	return function (state: State) {
		let hasChanged = false;
		let filterNamesUnchanged = true;

		// Cached results are only valid for the filter registry (and its set of
		// registered functions) they were computed with. A selector shared across
		// requests/registries must never return another registry's result.
		const registry = getActiveFilterRegistry();
		const registryVersion = registry.getVersion();
		const registryUnchanged =
			cache.registry === registry &&
			cache.registryVersion === registryVersion;
		if (!registryUnchanged) {
			hasChanged = true;
		}

		const source = featureSourceSelector(state);
		if (source !== cache.source) {
			cache.source = source;
			hasChanged = true;

			const filterNames = (() => {
				if (targetControllerName) {
					const targetState = state[targetControllerName] as
						| undefined
						| {
								overrideFeatureSourceFilters?: Array<string>;
						  };

					if (
						targetState &&
						"overrideFeatureSourceFilters" in targetState
					) {
						return targetState.overrideFeatureSourceFilters;
					}
				}
				return source !== undefined
					? getSourceFilters(source)
					: undefined;
			})();

			filterNamesUnchanged = sameFilterNameOrder(
				filterNames,
				cache.filterNames,
			);

			if (filterNames !== cache.filterNames) {
				cache.filterNames = filterNames;

				filtersSelector = (state) =>
					Object.fromEntries(
						filterNames?.map((filter) => [
							filter,
							state[filter] as string,
						]) ?? [],
					);
			}
		}

		const filters = filtersSelector(state);
		// Neither the source state nor the filter values changed: return the
		// cached result so its reference stays stable. Observers compare by
		// reference (observeState, useSelector); a fresh object here makes every
		// subscriber of this source run on every dispatch.
		if (
			!hasChanged &&
			cache.state !== undefined &&
			shallowEqualRecords(filters, cache.filters)
		) {
			return cache.state;
		}
		if (
			registryUnchanged &&
			cache.state &&
			source?.featuresKey &&
			source.featuresKey === cache.featuresKey &&
			shallowEqualRecords(filters, cache.filters) &&
			filterNamesUnchanged
		) {
			cache.source = source;
			cache.state = source && {
				...source,
				data: cache.state.data
					? {
							...source.data,
							features: cache.state.data.features,
						}
					: source.data,
				ids: cache.state.ids,
				featuresById: cache.state.featuresById,
			};
			return cache.state;
		}

		if (!shallowEqualRecords(filters, cache.filters)) {
			cache.filters = filters;
			hasChanged = true;
		}

		if (hasChanged) {
			const filteredFeatures =
				filters && source?.data?.features
					? applyFilters(
							filters,
							source.data.features,
							featureSourceId,
							registry,
						)
					: undefined;

			cache.state = source && {
				...source,
				data: filteredFeatures
					? {
							...source.data,
							type: "FeatureCollection",
							features: filteredFeatures,
						}
					: source.data,
				ids: filteredFeatures
					? getFeatureIds(filteredFeatures)
					: source.ids,
				featuresById: filteredFeatures
					? getFeaturesById(filteredFeatures)
					: source.featuresById,
			};
			cache.featuresKey = source?.featuresKey;
			cache.registry = registry;
			cache.registryVersion = registryVersion;
		}

		return cache.state;
	};
}

/*
type TagGroup = {
	andJunction: boolean;
	tags: Array<string>;
};

**
 * Returns tag groups for features
 *
 * @param features features
 * @returns tag groups
 *
export const tagGroupsFromFeaturesSelector = (features: Array<Feature>) => {
	const result: Record<string, TagGroup> = {};
	if (features) {
		features.forEach((entry) => {
			const featureTagGroups = entry.properties?.tagGroups;
			if (!featureTagGroups) {
				return;
			}

			Object.keys(featureTagGroups).forEach((key) => {
				// hier müssen nicht nur die Objekte gemergt werden, sondern die Inhalte des Array .tags
				const existingTagGroup = result[key];
				const featureTagGroup = featureTagGroups[key];
				result[key] = {
					andJunction:
						featureTagGroup.andJunction ||
						existingTagGroup?.andJunction,
					tags: existingTagGroup
						? union(existingTagGroup.tags, featureTagGroup.tags)
						: featureTagGroup.tags,
				};
			});
		});
	}

	return result;
};
 */

type TagGroupWithCount = {
	count: number;
	tags: Record<string, number>;
};

/**
 * Returns grouped tags with count
 *
 * @param features features
 * @returns grouped tags with count
 */
export function getGroupedTagsWithCountFromFeatures(features: Array<Feature>) {
	// The names come from the data. An object already has a `constructor`.
	const result = new Map<
		string,
		{count: number; tags: Map<string, number>}
	>();
	if (features) {
		features.forEach((entry) => {
			const featureTagGroups = entry.properties?.tagGroups as
				Record<"tags", {tags?: Array<string>}> | undefined;
			if (!featureTagGroups) {
				return;
			}

			Object.entries(featureTagGroups).forEach(([name, group]) => {
				const tagsForGroup = group.tags;
				const tagGroupWithCount = result.get(name) ?? {
					count: 0,
					tags: new Map<string, number>(),
				};
				result.set(name, tagGroupWithCount);

				if (tagsForGroup && tagsForGroup.length) {
					tagGroupWithCount.count += 1;
					tagsForGroup.forEach((tag) => {
						tagGroupWithCount.tags.set(
							tag,
							(tagGroupWithCount.tags.get(tag) ?? 0) + 1,
						);
					});
				}
			});
		});
	}
	return Object.fromEntries(
		[...result].map(
			([name, {count, tags}]): [string, TagGroupWithCount] => [
				name,
				{count, tags: Object.fromEntries(tags)},
			],
		),
	);
}

export function createTagsWithCountFromFeatureSourceSelector(
	featureSourcesControllerName: string,
	featureSourceId: string,
): Selector<State, Record<string, TagGroupWithCount>> {
	const featureSourceSelector = createUnfilteredFeaturesSelector(
		featureSourcesControllerName,
		featureSourceId,
	);

	return createSelector(
		[featureSourceSelector],
		getGroupedTagsWithCountFromFeatures,
	);
}

export const mapFeaturesToFeatureSource = <TFeature extends Feature = Feature>(
	features: Array<TFeature>,
): FeatureSourceState => ({
	type: "local",
	lastUpdate: Date.now(),
	lastActionType: null,
	data: {
		type: "FeatureCollection",
		features: features,
	},
});

/**
 * Checks if the feature source state warrants an update
 *
 * @param state state to check
 * @returns true if update is due, false otherwise
 */
export function getIsDue(state: FeatureSourceState) {
	// always okay if we do not refresh, but load if we have not loaded yet
	if (state.doRefresh !== true || !state.timer || state.timer < 1) {
		return !state.lastUpdate;
	}

	// otherwise check timer
	const now = +new Date();
	return now - (state.lastUpdate || 0) >= state.timer;
}
