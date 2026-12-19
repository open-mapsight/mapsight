import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";

import type {FeatureSelectionState} from "@mapsight/core/lib/feature-selections/selectors";
import {
	createFeatureSelectionSelector,
	getFilteredFeatures,
} from "@mapsight/core/lib/feature-selections/selectors";
import type {FeatureId, State} from "@mapsight/core/types";

import {FEATURE_SELECTIONS} from "../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
	FEATURE_SELECTION_SELECT,
} from "../config/feature/selections";

const EMPTY_FEATURE_IDS: FeatureId[] = [];
const EMPTY_FEATURE_ID_SET: ReadonlySet<FeatureId> = new Set();

const createFilteredFeatureIdsSelector = (
	selectionSelector: Selector<State, FeatureSelectionState | undefined>,
): Selector<State, FeatureId[]> =>
	createSelector(selectionSelector, (selection) => {
		return getFilteredFeatures(selection) ?? EMPTY_FEATURE_IDS;
	});

const createFilteredFeatureIdSetSelector = (
	idsSelector: Selector<State, FeatureId[]>,
): Selector<State, ReadonlySet<FeatureId>> =>
	createSelector(idsSelector, (ids) =>
		ids.length === 0 ? EMPTY_FEATURE_ID_SET : new Set(ids),
	);

export const selectSelectionFeatureIdsSelector =
	createFilteredFeatureIdsSelector(
		createFeatureSelectionSelector(
			FEATURE_SELECTIONS,
			FEATURE_SELECTION_SELECT,
		),
	);

export const preselectSelectionFeatureIdsSelector =
	createFilteredFeatureIdsSelector(
		createFeatureSelectionSelector(
			FEATURE_SELECTIONS,
			FEATURE_SELECTION_PRESELECT,
		),
	);

export const highlightSelectionFeatureIdsSelector =
	createFilteredFeatureIdsSelector(
		createFeatureSelectionSelector(
			FEATURE_SELECTIONS,
			FEATURE_SELECTION_HIGHLIGHT,
		),
	);

export const selectSelectionFeatureIdSetSelector =
	createFilteredFeatureIdSetSelector(selectSelectionFeatureIdsSelector);

export const preselectSelectionFeatureIdSetSelector =
	createFilteredFeatureIdSetSelector(preselectSelectionFeatureIdsSelector);

export const highlightSelectionFeatureIdSetSelector =
	createFilteredFeatureIdSetSelector(highlightSelectionFeatureIdsSelector);

/** True when the primary select selection contains at least one feature. */
export const hasSelectSelectionSelector = createSelector(
	selectSelectionFeatureIdsSelector,
	(ids) => ids.length > 0,
);

export function createIsSelectedSelector(
	featureId: FeatureId,
): Selector<State, boolean> {
	return (state: State) =>
		selectSelectionFeatureIdSetSelector(state).has(featureId);
}

export function createIsPreselectedSelector(
	featureId: FeatureId,
): Selector<State, boolean> {
	return (state: State) =>
		preselectSelectionFeatureIdSetSelector(state).has(featureId);
}

export function createIsHighlightedSelector(
	featureId: FeatureId,
): Selector<State, boolean> {
	return (state: State) =>
		highlightSelectionFeatureIdSetSelector(state).has(featureId);
}
