import {useMemo} from "react";
import {useDispatch, useSelector} from "react-redux";

import {
	deselectAll,
	selectExclusively,
} from "@mapsight/core/lib/feature-selections/actions";
import {createFeatureSelectionSelector} from "@mapsight/core/lib/feature-selections/selectors";
import type {FeatureId} from "@mapsight/core/types";

import {FEATURE_SELECTIONS} from "../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../config/feature/selections";

/**
 * Bind a single-choice control to a feature selection. The default is the
 * selection shared by pins, the feature list and the details panel.
 * Selecting an id replaces the selection. Clearing removes every id.
 */
export default function useFeatureSelection(
	selectionId: string = FEATURE_SELECTION_SELECT,
	controllerName: string = FEATURE_SELECTIONS,
) {
	const dispatch = useDispatch();
	const selector = useMemo(
		() => createFeatureSelectionSelector(controllerName, selectionId),
		[controllerName, selectionId],
	);
	const selectedId = useSelector(selector)?.features?.[0];
	const actions = useMemo(
		() => ({
			select: (id: FeatureId) => {
				dispatch(selectExclusively(controllerName, selectionId, id));
			},
			clear: () => {
				dispatch(deselectAll(controllerName, selectionId));
			},
		}),
		[controllerName, selectionId, dispatch],
	);
	return useMemo(() => ({selectedId, ...actions}), [selectedId, actions]);
}
