import cloneDeep from "lodash/cloneDeep";
import isEmpty from "lodash/isEmpty";
import merge from "lodash/merge";

import {mergeAll} from "@mapsight/core/lib/base/actions";

import {createStorage} from "@mapsight/lib-redux/local-storage";

import pickPaths from "../../helpers/pick-paths";
import type {PluginInstance} from "../../types";
import {
	LIST_QUERY_PATHS,
	TAG_FILTER_PATHS,
	TIME_RANGE_PATHS,
} from "./filter-paths";

const defaultLocalStorageKey = "mapsight--v3-ui";
const defaultLocalStoragePaths = [
	//['app', 'isFullscreen'],
	//['app', 'view'],
	["app", "userPreferenceListVisible"],
];

const FILTER_PATHS = [
	...TAG_FILTER_PATHS,
	...LIST_QUERY_PATHS,
	...TIME_RANGE_PATHS,
];

/**
 * This plugin will synchronize some paths of the store with the browser's local storage and restored on initialization.
 * See {CreateOptions.localStorageKey} and {CreateOptions.localStoragePaths} for configuration.
 *
 * @param [options] options
 * @param [options.localStorageKey="mapsight--v3-ui"] storage key
 * @param [options.localStoragePaths] paths to store
 * @returns plugin instance
 */
export default function createPlugin({
	localStorageKey = defaultLocalStorageKey,
	localStoragePaths = defaultLocalStoragePaths,
} = {}): PluginInstance {
	if (typeof window === "undefined") {
		console.error("This plugin will only work as intended in the browser!");
	}

	let storage: ReturnType<typeof createStorage>;
	let pendingState: Record<string, unknown> | undefined;

	return {
		afterInit: function localStorageInitPlugin(context) {
			storage = createStorage(localStorageKey);

			// override initial state from local storage
			const savedState = storage.getLocalStorageState();
			const restoredState = pickPaths(savedState, localStoragePaths);

			// We cannot change the state before we have not at least rendered the
			// dehydrated html at least once to prevent a mixed up DOM when server-side
			// state and client-side determined state mismatch or has changed
			// since page load. If the app is not re-hydrated but initially rendered
			// in the client we can omit the additional render and set the restored
			// state on creation (before render).
			if (context.isStateReHydrated) {
				pendingState = restoredState;
				(context.restoredStates ??= []).push(pendingState);
			} else {
				if (!isEmpty(pickPaths(restoredState, FILTER_PATHS))) {
					context.filtersBeforeRestore ??= cloneDeep(
						pickPaths(context.initialState, FILTER_PATHS),
					);
				}
				merge(context.initialState, restoredState);
			}
		},
		afterCreate: function localStorageCreatePlugin({store}) {
			// sync local storage
			if (store && localStoragePaths) {
				storage.synchronizePathsToLocalStorage(
					store,
					localStoragePaths,
				);
			}
		},
		afterRender: function localStorageAfterRenderPlugin({store}) {
			if (store && pendingState) {
				const restoredState = pendingState;
				pendingState = undefined;
				store.dispatch(mergeAll(restoredState));
			}
		},
	};
}
