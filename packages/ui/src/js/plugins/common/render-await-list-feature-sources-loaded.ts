import {compose} from "@reduxjs/toolkit";

import {async} from "@mapsight/core/lib/base/actions";
import type {LoadOptions} from "@mapsight/core/lib/feature-sources/actions";
import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
	load,
} from "@mapsight/core/lib/feature-sources/actions";
import {hasFeatureSourceLoadError} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";

import {
	FEATURE_LIST,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import type createActionWatcher from "../../helpers/create-action-watcher";
import get from "../../helpers/get-path";
import type {MapsightUiContext, PluginInstance} from "../../types";
import {settleWithin} from "./await-deadline";
import {createWatcherPerContext} from "./watcher-per-context";

const defaultLoadOptions: LoadOptions = {};
const defaultListControllerName = FEATURE_LIST;

/**
 * This plugin will delay the render until the feature source for the list is loaded
 *
 * @param [options] options
 * @param [options.loadOptions] options passed to the load function (depending on source type)
 * @param [options.listControllerName="list"] list controller name
 * @param [options.awaitTimeoutMs=60000] render with the data that is there after this time, 0 for no limit
 * @returns plugin instance
 */
export default function createPlugin(
	options: {
		loadOptions?: LoadOptions;
		listControllerName?: string;
		awaitTimeoutMs?: number;
	} = {},
): PluginInstance {
	const {
		loadOptions = defaultLoadOptions,
		listControllerName = defaultListControllerName,
		awaitTimeoutMs,
	} = options;

	const getActionWatcher = createWatcherPerContext();

	return {
		afterInit: function renderAwaitListFeatureSourcesLoadedInitPlugin(
			context,
		) {
			const {enhancer} = getActionWatcher(context);
			// @ts-expect-error TODO
			context.storeEnhancer = context.storeEnhancer
				? compose(context.storeEnhancer, enhancer)
				: enhancer;
		},

		beforeRender: function renderAwaitListFeatureSourcesLoadedRenderPlugin(
			context,
		) {
			if (!context.canPluginsDelayRender) {
				return Promise.resolve(undefined);
			}

			const listFeatureSourceId = getListFeatureSourceId(
				context,
				listControllerName,
			);
			if (!listFeatureSourceId) {
				return Promise.resolve(undefined);
			}

			const actionWatcher = getActionWatcher(context);
			const memberIds = getCombinedMemberIds(
				context,
				listFeatureSourceId,
			);

			// Combined sources only aggregate already-loaded members. Load
			// members first, then force-refresh the combined id so its loader
			// (and list markup) see real features before SSR emit.
			const initialIds =
				memberIds.length > 0 ? memberIds : [listFeatureSourceId];

			const loads = waitForFeatureSourceLoads(
				context,
				actionWatcher,
				initialIds,
				loadOptions,
			).then(() => {
				if (memberIds.length === 0) {
					return;
				}
				return waitForFeatureSourceLoads(
					context,
					actionWatcher,
					[listFeatureSourceId],
					{...loadOptions, forceRefresh: true},
				);
			});

			return settleWithin(
				context,
				loads,
				[actionWatcher],
				awaitTimeoutMs,
				(timeoutMs) =>
					`The list source "${listFeatureSourceId}" did not load within ${timeoutMs} ms (awaitTimeoutMs). Rendering without waiting for it.`,
			);
		},
	};
}

function waitForFeatureSourceLoads(
	context: MapsightUiContext,
	actionWatcher: ReturnType<typeof createActionWatcher>,
	featureSourceIds: string[],
	loadOptions: LoadOptions,
): Promise<void> {
	const sources = context.store?.getState()[FEATURE_SOURCES];
	const loadableIds = featureSourceIds.filter((id) => {
		if (!sources || !Object.hasOwn(sources, id)) return false;
		const source = sources[id];
		// Disabled/unconfigured lists can retain a default source id. Missing
		// sources and settled failures produce no new load completion to await.
		return (
			source &&
			(source.isLoading ||
				loadOptions.forceRefresh ||
				!hasFeatureSourceLoadError(source))
		);
	});
	if (!loadableIds.length) {
		return Promise.resolve();
	}

	return new Promise<void>(function (resolve) {
		let remaining = [...loadableIds];

		actionWatcher.handler = (action) => {
			const completedId: unknown = action.id;
			if (
				typeof completedId === "string" &&
				(action.type === LOAD_FEATURE_SOURCE_SUCCESS ||
					action.type === LOAD_FEATURE_SOURCE_ERROR)
			) {
				if (remaining.indexOf(completedId) > -1) {
					remaining = remaining.filter((f) => f !== completedId);
				}

				if (!remaining.length) {
					actionWatcher.handler = null;
					resolve();
				}
			}
		};

		loadableIds.forEach((featureSourceId) =>
			context.store?.dispatch(
				async(load(FEATURE_SOURCES, featureSourceId, loadOptions)),
			),
		);
	});
}

function getListFeatureSourceId(
	context: MapsightUiContext,
	listControllerName: string,
): string | undefined {
	const listFeatureSourceId = get(context.baseMapsightConfig, [
		listControllerName,
		"featureSource",
	]) as string | undefined;

	return typeof listFeatureSourceId === "string"
		? listFeatureSourceId
		: undefined;
}

/**
 * Member ids when `list.featureSource` is `combined`. Member names often live
 * on the store after plugins like combined-visible-layers run in afterCreate.
 */
function getCombinedMemberIds(
	context: MapsightUiContext,
	listFeatureSourceId: string,
): string[] {
	const sources =
		context.store?.getState()?.[FEATURE_SOURCES] ??
		(get(context.baseMapsightConfig, ["featureSources"]) as
			FeatureSourcesState | undefined);

	const listSource = sources?.[listFeatureSourceId];
	if (
		listSource?.type !== "combined" ||
		!Array.isArray(listSource.featureSourceNames)
	) {
		return [];
	}

	return listSource.featureSourceNames.filter(
		(memberId): memberId is string =>
			typeof memberId === "string" && memberId !== "",
	);
}
