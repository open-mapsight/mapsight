import merge from "lodash/merge";

import type {CreateOptions} from "./types";

/**
 * Deep-merge create options, but keep injected singleton/scope instances by
 * reference (`featureSourceCache`, `runtimeScope`). Lodash merge clones plain
 * objects, which breaks WeakMap identity (featureSourceCache) and live scope
 * identity between caller, AsyncLocalStorage, and React context (runtimeScope).
 */
export function mergeCreateOptions(
	defaults: CreateOptions,
	createOptions: CreateOptions,
): CreateOptions {
	const {runtimeScope: _defaultRuntimeScope, ...mergeableDefaults} = defaults;
	const {runtimeScope: _createRuntimeScope, ...mergeableCreateOptions} =
		createOptions;
	const merged: CreateOptions = merge(
		{},
		mergeableDefaults,
		mergeableCreateOptions,
	);
	merged.featureSourceCache = createOptions.featureSourceCache;
	const runtimeScope = createOptions.runtimeScope ?? defaults.runtimeScope;
	if (runtimeScope !== undefined) {
		merged.runtimeScope = runtimeScope;
	}
	return merged;
}
