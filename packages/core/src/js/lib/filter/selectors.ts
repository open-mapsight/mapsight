import type {
	FilterFunction,
	FilterRegistry,
	FilterRegistryInitial,
	FilterRegistryOptions,
	FilterRegistryScopeResolver,
	FilterState,
	FiltersState,
} from "@/lib/filter/types";
import type {Feature} from "@/types";

export type {
	FilterRegistry,
	FilterRegistryInitial,
	FilterRegistryOptions,
	FilterRegistryScopeResolver,
};

function isFilterRegistry(
	value: FilterRegistryInitial,
): value is FilterRegistry {
	return (
		typeof value === "object" &&
		value !== null &&
		"entries" in value &&
		typeof value.entries === "function" &&
		"add" in value &&
		typeof value.add === "function" &&
		"get" in value &&
		typeof value.get === "function" &&
		"clone" in value &&
		typeof value.clone === "function"
	);
}

function isIterableEntries(
	value: FilterRegistryInitial,
): value is Iterable<readonly [string, FilterFunction]> {
	return (
		typeof value === "object" &&
		value !== null &&
		Symbol.iterator in value &&
		typeof (value as Iterable<unknown>)[Symbol.iterator] === "function"
	);
}

function createFilterRegistryInternal(
	initial?: FilterRegistryInitial,
	options?: FilterRegistryOptions,
	initialDeletedKeys?: Iterable<string>,
): FilterRegistry {
	const inheritDefaults = options?.inheritDefaults === true;
	const entriesMap = new Map<string, FilterFunction>();
	const deletedKeys = new Set<string>(initialDeletedKeys);
	let localVersion = 0;

	if (initial !== undefined) {
		if (isFilterRegistry(initial)) {
			for (const [key, fn] of initial.entries()) {
				entriesMap.set(key, fn);
			}
		} else if (isIterableEntries(initial)) {
			for (const [key, fn] of initial) {
				entriesMap.set(key, fn);
			}
		} else {
			for (const [key, fn] of Object.entries(initial)) {
				entriesMap.set(key, fn);
			}
		}
	}

	const registry: FilterRegistry = {
		add(filterKey, filterFunction) {
			entriesMap.set(filterKey, filterFunction);
			deletedKeys.delete(filterKey);
			localVersion++;
		},
		get(filterKey) {
			if (entriesMap.has(filterKey)) {
				return entriesMap.get(filterKey);
			}
			if (
				inheritDefaults &&
				!deletedKeys.has(filterKey) &&
				registry !== defaultFilterRegistry
			) {
				return defaultFilterRegistry.get(filterKey);
			}
			return undefined;
		},
		has(filterKey) {
			if (entriesMap.has(filterKey)) {
				return true;
			}
			if (
				inheritDefaults &&
				!deletedKeys.has(filterKey) &&
				registry !== defaultFilterRegistry
			) {
				return defaultFilterRegistry.has(filterKey);
			}
			return false;
		},
		delete(filterKey) {
			const existedLocally = entriesMap.delete(filterKey);
			if (inheritDefaults && registry !== defaultFilterRegistry) {
				const existedInDefault =
					!deletedKeys.has(filterKey) &&
					defaultFilterRegistry.has(filterKey);
				deletedKeys.add(filterKey);
				const existed = existedLocally || existedInDefault;
				if (existed) {
					localVersion++;
				}
				return existed;
			}
			if (existedLocally) {
				localVersion++;
			}
			return existedLocally;
		},
		getVersion() {
			// Both counters only ever grow, so their sum changes whenever either
			// the local entries or the inherited default entries change.
			if (inheritDefaults && registry !== defaultFilterRegistry) {
				return localVersion + defaultFilterRegistry.getVersion();
			}
			return localVersion;
		},
		entries() {
			if (!inheritDefaults || registry === defaultFilterRegistry) {
				return entriesMap.entries();
			}
			const merged = new Map<string, FilterFunction>();
			for (const [key, fn] of defaultFilterRegistry.entries()) {
				if (!deletedKeys.has(key)) {
					merged.set(key, fn);
				}
			}
			for (const [key, fn] of entriesMap.entries()) {
				merged.set(key, fn);
			}
			return merged.entries();
		},
		clone(cloneOptions) {
			const nextInherit =
				cloneOptions?.inheritDefaults ?? inheritDefaults;
			if (nextInherit) {
				return createFilterRegistryInternal(
					entriesMap,
					{inheritDefaults: true},
					deletedKeys,
				);
			}
			return createFilterRegistryInternal(registry.entries(), {
				inheritDefaults: false,
			});
		},
	};

	return registry;
}

const defaultFilterRegistry: FilterRegistry = createFilterRegistryInternal(
	undefined,
	{inheritDefaults: false},
);

const filterRegistryStack: Array<FilterRegistry> = [];
let filterRegistryScopeResolver: FilterRegistryScopeResolver | null = null;

/**
 * Create a new, isolated filter function registry.
 *
 * By default (`inheritDefaults: false`), the registry only resolves functions
 * explicitly added to it (or copied from `initial`). Pass
 * `{inheritDefaults: true}` to fall back to the default module-level registry
 * for keys not overridden or deleted on this instance.
 */
export function createFilterRegistry(
	initial?: FilterRegistryInitial,
	options?: FilterRegistryOptions,
): FilterRegistry {
	return createFilterRegistryInternal(initial, options);
}

/**
 * Return the default module-level filter registry used when no explicit or
 * scoped registry is active.
 */
export function getDefaultFilterRegistry(): FilterRegistry {
	return defaultFilterRegistry;
}

/**
 * Resolve the currently active filter registry:
 * 1. Innermost active `runWithFilterRegistry` scope
 * 2. Resolver configured via `setFilterRegistryScopeResolver` (e.g. Node ALS)
 * 3. Default module-level filter registry
 */
export function getActiveFilterRegistry(): FilterRegistry {
	if (filterRegistryStack.length > 0) {
		return filterRegistryStack[filterRegistryStack.length - 1]!;
	}
	const resolved = filterRegistryScopeResolver?.();
	if (resolved) {
		return resolved;
	}
	return defaultFilterRegistry;
}

/**
 * Execute `fn` synchronously with `registry` as the active filter registry.
 * Safe for nested and re-entrant calls; always restores the previous registry
 * in `finally`.
 *
 * Memoized selectors such as `createFilteredFeatureSourceSelector` key their
 * caches on the active registry identity and its `getVersion()` counter, so a
 * selector instance shared across registries recomputes instead of leaking
 * results filtered by another registry.
 */
export function runWithFilterRegistry<T>(
	registry: FilterRegistry,
	fn: () => T,
): T {
	filterRegistryStack.push(registry);
	try {
		return fn();
	} finally {
		filterRegistryStack.pop();
	}
}

/**
 * Register a runtime-agnostic scope resolver (for example backed by Node's
 * `AsyncLocalStorage` in an SSR host) so concurrent async renders resolve their
 * per-request `FilterRegistry` without bundling `node:async_hooks` in core.
 * Pass `null` to clear.
 */
export function setFilterRegistryScopeResolver(
	resolver: FilterRegistryScopeResolver | null,
): void {
	filterRegistryScopeResolver = resolver;
}

/**
 * Return the currently installed scope resolver, or `null` if none is set.
 */
export function getFilterRegistryScopeResolver(): FilterRegistryScopeResolver | null {
	return filterRegistryScopeResolver;
}

/**
 * Register a filter function under `filterKey`.
 *
 * Writes into `filterRegistry` when explicitly provided, otherwise into the
 * currently active filter registry (scoped registry if one is active, or the
 * default module-level registry).
 */
export const addFilterFunction = (
	filterKey: string,
	filterFunction: FilterFunction,
	filterRegistry?: FilterRegistry,
) => {
	(filterRegistry ?? getActiveFilterRegistry()).add(
		filterKey,
		filterFunction,
	);
};

const applyFilter = (
	features: Array<Feature>,
	filterKey: string,
	filterState: FilterState,
	featureSourceId: string,
	registry: FilterRegistry,
) => {
	const filterFunction = registry.get(filterKey);
	if (filterFunction) {
		return filterFunction(features, filterState, featureSourceId);
	}

	console.info(
		`No filter function defined for ${filterKey}. skipping filter`,
	);
	return features;
};

/**
 * Applies filter to features.
 *
 * Resolution order for the filter registry:
 * 1. Explicit `filterRegistry` argument
 * 2. Active synchronous `runWithFilterRegistry` scope
 * 3. Async scope resolver set via `setFilterRegistryScopeResolver`
 * 4. Default module-level filter registry
 *
 * @param filters Filters state
 * @param features Array of features to filter
 * @param featureSourceId id of the feature source
 * @param filterRegistry optional explicit filter registry to resolve functions from
 * @returns Array of filtered features
 */
export const applyFilters = (
	filters: FiltersState,
	features: Array<Feature>,
	featureSourceId: string,
	filterRegistry?: FilterRegistry,
) => {
	const registry = filterRegistry ?? getActiveFilterRegistry();
	return Object.keys(filters).reduce(
		(filteredFeatures, filterKey) =>
			applyFilter(
				filteredFeatures,
				filterKey,
				filters[filterKey],
				featureSourceId,
				registry,
			),
		features,
	);
};
