import {useMemo} from "react";
import {useDispatch} from "react-redux";

import {
	setData,
	updateFeatureProperty,
	updateFeatures,
} from "@mapsight/core/lib/feature-sources/actions";
import type {FeatureSourceData} from "@mapsight/core/lib/feature-sources/types";
import type {Feature, FeatureId} from "@mapsight/core/types";

import {FEATURE_SOURCES} from "../config/constants/controllers";

/**
 * Edit a feature source in the current Instance. Supply the feature properties
 * type to check property names and values. Changes live in the Mapsight store.
 */
export default function useFeatureSourceActions<
	Properties extends object = Record<string, unknown>,
>(sourceId: string, controllerName: string = FEATURE_SOURCES) {
	const dispatch = useDispatch();
	return useMemo(
		() => ({
			updateFeatureProperty: <Key extends keyof Properties & string>(
				id: FeatureId,
				key: Key,
				value: Properties[Key],
				options?: Parameters<typeof updateFeatureProperty>[5],
			) => {
				dispatch(
					updateFeatureProperty(
						controllerName,
						sourceId,
						id,
						key,
						value,
						options,
					),
				);
			},
			updateFeatures: (
				features: Feature[],
				options?: Parameters<typeof updateFeatures>[3],
			) => {
				dispatch(
					updateFeatures(controllerName, sourceId, features, options),
				);
			},
			setData: (data: FeatureSourceData) => {
				dispatch(setData(controllerName, sourceId, data));
			},
		}),
		[dispatch, controllerName, sourceId],
	);
}
