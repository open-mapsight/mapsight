import {compose} from "@reduxjs/toolkit";

import {async} from "@mapsight/core/lib/base/actions";
import type {FeatureSelectionsState} from "@mapsight/core/lib/feature-selections/selectors";
import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";
import {findFeatureInFeatureSourcesById} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import type {State} from "@mapsight/core/types";

import {DETAILS_CONTENT_STATE_KEY} from "../../config/constants/app";
import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import getFeatureProperty from "../../helpers/get-feature-property";
import {
	FETCH_TEXT_FAILURE,
	FETCH_TEXT_RESET,
	FETCH_TEXT_STATUS_ERROR,
	FETCH_TEXT_STATUS_LOADING,
	FETCH_TEXT_STATUS_SUCCESS,
	FETCH_TEXT_SUCCESS,
	setFeatureDetailsUrl,
} from "../../store/actions";
import type {
	FetchTextState,
	MapsightUiContext,
	MapsightUiFeature,
	MapsightUiFeatureProperty,
	PluginInstance,
} from "../../types";
import {settleWithin} from "./await-deadline";
import {createWatcherPerContext} from "./watcher-per-context";

const defaultFeatureSelection = "select";
const defaultFeatureSelectionsController = FEATURE_SELECTIONS;
const defaultFeaturePropertyDetailsUrl = "detailsUrl";

/** Queued behind the loads other plugins request, see `beforeRender`. */
const QUEUED_LOADS_STARTED = "MAPSIGHT_UI_QUEUED_LOADS_STARTED";

/**
 * This plugin will delay the render until the details of the feature has been loaded
 *
 * @param [options] options
 * @param [options.featureSelectionsController] name of the feature selections controller, defaults to mapsight ui default
 * @param [options.featureSelection="select"] name of the feature selection to track
 * @param [options.featurePropertyDetailsUrl="detailsUrl"] feature property to get the details url from
 * @param [options.awaitTimeoutMs=60000] render with the data that is there after this time, 0 for no limit
 * @returns plugin instance
 */
export default function createFeatureDetailsLoadedPlugin(
	options: {
		featureSelection?: string;
		featureSelectionsController?: string;
		featurePropertyDetailsUrl?: MapsightUiFeatureProperty;
		awaitTimeoutMs?: number;
	} = {},
): PluginInstance {
	const {
		featureSelection = defaultFeatureSelection,
		featureSelectionsController = defaultFeatureSelectionsController,
		featurePropertyDetailsUrl = defaultFeaturePropertyDetailsUrl,
		awaitTimeoutMs,
	} = options;

	const getSourcesWatcher = createWatcherPerContext();
	const getDetailsWatcher = createWatcherPerContext();

	return {
		afterInit: function runAwaitFeatureDetailsLoadedInitPlugin(context) {
			// @ts-expect-error TODO
			context.storeEnhancer = context.storeEnhancer
				? compose(
						context.storeEnhancer,
						getSourcesWatcher(context).enhancer,
						getDetailsWatcher(context).enhancer,
					)
				: compose(
						getSourcesWatcher(context).enhancer,
						getDetailsWatcher(context).enhancer,
					);
		},

		beforeRender: function runAwaitFeatureDetailsLoadedRenderPlugin(
			context,
		) {
			if (!context.canPluginsDelayRender) {
				return Promise.resolve(undefined);
			}

			const actionWatcherSources = getSourcesWatcher(context);
			const actionWatcherDetails = getDetailsWatcher(context);
			const featureId = getSelectedFeatureId(
				context,
				featureSelection,
				featureSelectionsController,
			);

			const details = new Promise<void>(function (resolve) {
				let settled = false;
				let queuedLoadsStarted = false;
				const finish = () => {
					if (settled) return;
					settled = true;
					actionWatcherSources.handler = null;
					actionWatcherDetails.handler = null;
					resolve();
				};

				if (!featureId || !context.store) {
					finish();
					return;
				}

				const store = context.store;

				function hasLoadingSource(
					sources: FeatureSourcesState | undefined,
				) {
					if (!sources) return false;
					return Object.values(sources).some((source) =>
						Boolean(source?.isLoading),
					);
				}

				function checkSources() {
					if (settled || !featureId) return;

					const sources = store.getState()[FEATURE_SOURCES];
					const feature = sources
						? findFeatureInFeatureSourcesById(sources, featureId)
						: undefined;
					if (!feature) {
						if (queuedLoadsStarted && !hasLoadingSource(sources)) {
							finish();
						}
						return;
					}

					const detailsUrl = getFeatureProperty(
						feature as MapsightUiFeature,
						featurePropertyDetailsUrl,
					);
					if (!detailsUrl || typeof detailsUrl !== "string") {
						// no need to wait, because we do not have a details url to load
						finish();
						return;
					}

					const detailsState = detailsContentState(context);
					if (
						detailsState?.url === detailsUrl &&
						(detailsState.status === FETCH_TEXT_STATUS_SUCCESS ||
							detailsState.status === FETCH_TEXT_STATUS_ERROR)
					) {
						finish();
						return;
					}

					actionWatcherDetails.handler = (action) => {
						if (
							action.key === DETAILS_CONTENT_STATE_KEY &&
							(action.type === FETCH_TEXT_SUCCESS ||
								action.type === FETCH_TEXT_FAILURE ||
								action.type === FETCH_TEXT_RESET)
						) {
							finish();
						}
					};
					if (
						detailsState?.url === detailsUrl &&
						detailsState.status === FETCH_TEXT_STATUS_LOADING
					) {
						return;
					}
					store.dispatch(setFeatureDetailsUrl(detailsUrl));
					const afterDispatch = detailsContentState(context);
					if (afterDispatch?.status !== FETCH_TEXT_STATUS_LOADING) {
						finish();
					}
				}

				checkSources();

				if (!settled) {
					actionWatcherSources.handler = (action) => {
						if (action.type === QUEUED_LOADS_STARTED) {
							queuedLoadsStarted = true;
							checkSources();
						}
						// wait for feature sources to settle
						if (
							action.type === LOAD_FEATURE_SOURCE_SUCCESS ||
							action.type === LOAD_FEATURE_SOURCE_ERROR
						) {
							checkSources();
						}
					};

					// Other plugins queue their loads with `async()` in this same
					// phase, so `isLoading` is not set yet. Let them all run, then
					// queue behind them before concluding that nothing is loading.
					void Promise.resolve().then(() => {
						if (!settled) {
							store.dispatch(async({type: QUEUED_LOADS_STARTED}));
						}
					});
				}
			});

			return settleWithin(
				context,
				details,
				[actionWatcherSources, actionWatcherDetails],
				awaitTimeoutMs,
				(timeoutMs) =>
					`The details of the selected feature did not load within ${timeoutMs} ms (awaitTimeoutMs). Rendering without waiting for them.`,
			);
		},
	};
}

function getSelectedFeatureId(
	context: MapsightUiContext,
	featureSelection: string,
	featureSelectionsControllerName: string,
) {
	const fromStore = (
		(context.store?.getState() as State | undefined)?.[
			featureSelectionsControllerName
		] as FeatureSelectionsState | undefined
	)?.[featureSelection]?.features?.[0];
	if (fromStore) {
		return fromStore;
	}

	const baseState = context.baseMapsightConfig?.[
		featureSelectionsControllerName
	] as FeatureSelectionsState | undefined;
	return baseState?.[featureSelection]?.features?.[0];
}

function detailsContentState(
	context: MapsightUiContext,
): FetchTextState | undefined {
	const app = context.store?.getState()?.app as
		Record<string, FetchTextState | undefined> | undefined;
	return app?.[DETAILS_CONTENT_STATE_KEY];
}
