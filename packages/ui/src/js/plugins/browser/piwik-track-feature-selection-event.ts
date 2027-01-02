import {
	createFeatureSelectionSelector,
	getFilteredFeatures,
} from "@mapsight/core/lib/feature-selections/selectors";

import {observeState} from "@mapsight/lib-redux/observe-state";

import * as c from "../../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../../config/feature/selections";
import {trackEvent} from "../../helpers/piwik";
import type {PluginInstance} from "../../types";

const defaultCategory = "Mapsight";
const defaultAction = "SelectedFeature";

const defaultFeatureSelectionsController = c.FEATURE_SELECTIONS;
const defaultFeatureSelection = FEATURE_SELECTION_SELECT;

/**
 * This plugin will track piwik actions when the a feature is selected
 *
 * @see `../../helpers/piwik`
 *
 * @param [options] options
 * @param [options.featureSelectionsController] name of the feature selections controller, defaults to mapsight ui default
 * @param [options.featureSelection="select"] name of the feature selection to track
 * @param [options.category="Mapsight"] piwik category to track
 * @param [options.action="SelectedFeature"]  piwik action to track
 * @returns plugin instance
 */
export default function createPlugin(
	options: {
		featureSelectionsController?: string;
		featureSelection?: string;
		category?: string;
		action?: string;
	} = {},
): PluginInstance {
	const {
		featureSelectionsController = defaultFeatureSelectionsController,
		featureSelection = defaultFeatureSelection,
		category = defaultCategory,
		action = defaultAction,
	} = options;

	return {
		afterCreate: function piwikTrackFullscreenToggleEvent(context) {
			const {store, createOptions} = context;
			if (!store || createOptions.tracking === false) return;

			observeState(
				store,
				createFeatureSelectionSelector(
					featureSelectionsController,
					featureSelection,
				),
				(selection) => {
					const filteredFeatures = getFilteredFeatures(selection);
					if (!filteredFeatures) return;

					const hasFeatures = !!filteredFeatures.length;

					if (hasFeatures) {
						trackEvent(
							category,
							action,
							featureSelection,
							JSON.stringify(filteredFeatures),
						);
					}
				},
			); // TODO: Check!
		},
	};
}
