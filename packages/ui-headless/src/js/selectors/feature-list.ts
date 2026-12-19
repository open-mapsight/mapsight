import {type Selector, createSelector} from "@reduxjs/toolkit";

import {getAllFeatures} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";
import {
	type FilterRegistry,
	getActiveFilterRegistry,
} from "@mapsight/core/lib/filter/selectors";

import {DEFAULT_LIST_PAGINATION} from "../config/constants/list";
import getFeatureProperty from "../helpers/get-feature-property";
import sortFeaturesByDistance from "../helpers/sort-features-by-distance";
import {
	type RootStateSlice,
	createFeatureSourceSelector,
	listFilterOptionsSelector,
	listPageSelector,
	listUiOptionsSelector,
} from "../store/selectors";
import type {MapsightUiFeature, MapsightUiFeatureProperty} from "../types";
import {
	preselectSelectionFeatureIdsSelector,
	selectSelectionFeatureIdsSelector,
} from "./feature-selection";

export type PaginatedFilteredFeaturesState = {
	features: MapsightUiFeature[];
	filteredFeatures: MapsightUiFeature[];
	page: number;
	featureCount: number;
};

function filterByQueries(queries: Array<string>, feature: MapsightUiFeature) {
	// TODO: This list of properties should be configurable!
	const properties: MapsightUiFeatureProperty[] = [
		"name",
		"listName",
		"listInformation",
		"description",
	];

	const values = [
		...properties.map((key) => getFeatureProperty(feature, key)),
		feature.id,
		// Historic hosts also searched these non-typed properties.
		(feature.properties as {roadNumber?: unknown} | undefined)?.roadNumber,
		(feature.properties as {source?: unknown} | undefined)?.source,
	]
		.filter((val) => !!val)
		.map((val) => String(val).toLowerCase());

	return queries.every((query) =>
		values.some((value) => value.indexOf(query) !== -1),
	);
}

export function filterFeatures(
	query: string | null,
	features: Array<MapsightUiFeature>,
) {
	const queries = (query || "").trim().toLowerCase().split(/\s+/g);

	if (queries.length === 0 || (queries.length === 1 && queries[0] === "")) {
		return features;
	}

	return features.filter((feature) => filterByQueries(queries, feature));
}

function paginateFeatures(
	features: Array<MapsightUiFeature>,
	page: number,
	itemsPerPage: number,
) {
	const offsetStart = page * itemsPerPage;
	const offsetEnd = offsetStart + itemsPerPage;

	return features.slice(offsetStart, offsetEnd);
}

export interface FeatureListOptions {
	listControllerName?: string;
	sort?: boolean;
	filter?: boolean;
}

/** Pure data transformation shared by the selector and React hooks. */
export function getFeatureListPage(
	source: FeatureSourceState | undefined,
	page: number,
	{query, places, sorting}: ReturnType<typeof listFilterOptionsSelector>,
	{
		filter = true,
		sort = true,
		itemsPerPage = DEFAULT_LIST_PAGINATION.itemsPerPage,
		paginationControl = DEFAULT_LIST_PAGINATION.paginationControl,
	}: Pick<FeatureListOptions, "filter" | "sort"> & {
		itemsPerPage?: number;
		paginationControl?: boolean;
	},
	selectedIds?: readonly string[],
): PaginatedFilteredFeaturesState {
	if (!source)
		return {features: [], filteredFeatures: [], featureCount: 0, page: 0};
	const features = getAllFeatures(source) as MapsightUiFeature[];
	let rows = filter ? filterFeatures(query ?? null, features) : features;
	// As on the web, showing selected rows only applies while one is selected.
	const selectedOnly = !!selectedIds?.length;
	if (selectedOnly) {
		const selected = new Set(selectedIds);
		rows = rows.filter((item) => selected.has(String(item.id)));
	}
	if (sort) rows = sortFeaturesByDistance(rows, places, sorting);
	const paginate = paginationControl && itemsPerPage > 0;
	// Keep the selection visible when it was chosen on a later page.
	const current =
		paginate && selectedOnly
			? Math.min(
					page,
					Math.max(0, Math.ceil(rows.length / itemsPerPage) - 1),
				)
			: page;
	return {
		features,
		featureCount: rows.length,
		page: current,
		filteredFeatures: paginate
			? paginateFeatures(rows, current, itemsPerPage)
			: rows,
	};
}

/** Create once per list. Camera samples and unrelated actions reuse the same result. */
export function createFeatureListSelector({
	listControllerName,
	filter,
	sort,
}: FeatureListOptions = {}): Selector<
	RootStateSlice,
	PaginatedFilteredFeaturesState
> {
	const source = createFeatureSourceSelector(listControllerName);
	const selectWithRegistry = createSelector(
		[
			source,
			listPageSelector,
			(state: RootStateSlice) =>
				listFilterOptionsSelector(state, source(state).featureSourceId),
			listUiOptionsSelector,
			(state: RootStateSlice) => {
				const options = listUiOptionsSelector(state);
				if (!options.showSelectedOnly) return;
				return options.selectionBehaviorSelection === "preselect"
					? preselectSelectionFeatureIdsSelector(state)
					: selectSelectionFeatureIdsSelector(state);
			},
			(_state: RootStateSlice, registry: FilterRegistry) => registry,
			(
				_state: RootStateSlice,
				_registry: FilterRegistry,
				registryVersion: number,
			) => registryVersion,
		],
		(
			{featureSource},
			page,
			filters,
			{paginationControl, itemsPerPage},
			ids,
		) =>
			getFeatureListPage(
				featureSource,
				page,
				filters,
				{filter, sort, itemsPerPage, paginationControl},
				ids,
			),
	);

	return (state: RootStateSlice) => {
		const registry = getActiveFilterRegistry();
		return selectWithRegistry(state, registry, registry.getVersion());
	};
}
