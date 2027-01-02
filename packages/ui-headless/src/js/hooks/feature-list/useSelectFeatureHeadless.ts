import {useCallback} from "react";
import {useDispatch, useSelector} from "react-redux";

import {selectListFeature} from "../../store/actions";
import {listUiOptionSelectionSelectionSelector} from "../../store/selectors";
import type {MapsightUiFeatureId, MapsightUiStore} from "../../types";

/**
 * Platform-agnostic feature selection helpers for headless and native UIs.
 * Clears highlights and selects/deselects against the configured list selection.
 */
export function useSelectFeatureHeadless() {
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	const selectionName = useSelector(listUiOptionSelectionSelectionSelector);

	const selectFeature = useCallback(
		(featureId: MapsightUiFeatureId) => {
			dispatch(selectListFeature(featureId));
		},
		[dispatch],
	);
	const clearSelection = useCallback(() => {
		dispatch(selectListFeature(null));
	}, [dispatch]);

	return {selectFeature, clearSelection, selectionName};
}

export default useSelectFeatureHeadless;
