import {useCallback} from "react";
import {useDispatch, useSelector} from "react-redux";

import {batchActions} from "redux-batched-actions";

import {
	deselectAll,
	selectExclusively,
} from "@mapsight/core/lib/feature-selections/actions";

import {FEATURE_SELECTIONS} from "../../config/constants/controllers";
import {FEATURE_SELECTION_HIGHLIGHT} from "../../config/feature/selections";
import {listUiOptionSelectionSelectionSelector} from "../../store/selectors";
import type {MapsightUiFeatureId} from "../../types";

/**
 * Platform-agnostic feature selection helpers for headless and native UIs.
 * Clears highlights and selects/deselects against the configured list selection.
 */
export function useSelectFeatureHeadless() {
	const dispatch = useDispatch();
	const selectionName = useSelector(listUiOptionSelectionSelectionSelector);

	const selectFeature = useCallback(
		(featureId: MapsightUiFeatureId) => {
			dispatch(
				batchActions([
					deselectAll(
						FEATURE_SELECTIONS,
						FEATURE_SELECTION_HIGHLIGHT,
					),
					selectExclusively(
						FEATURE_SELECTIONS,
						selectionName,
						String(featureId),
					),
				]) as never,
			);
		},
		[dispatch, selectionName],
	);

	const clearSelection = useCallback(() => {
		dispatch(
			batchActions([
				deselectAll(FEATURE_SELECTIONS, FEATURE_SELECTION_HIGHLIGHT),
				deselectAll(FEATURE_SELECTIONS, selectionName),
			]) as never,
		);
	}, [dispatch, selectionName]);

	return {selectFeature, clearSelection, selectionName};
}

export default useSelectFeatureHeadless;
