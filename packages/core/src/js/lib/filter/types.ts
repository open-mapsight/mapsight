import type {Feature} from "@/types";

/** Runtime filter slice state; shape depends on the filter implementation. */
export type FilterState = unknown;

export type FiltersState = Record<string, FilterState>;

export type FilterFunction = (
	features: Array<Feature>,
	filterState: FilterState,
	featureSourceId: string,
) => Array<Feature>;

export type FilterRegistryOptions = {
	/**
	 * When `true`, lookups that miss this registry fall back to the default
	 * module-level registry (unless overridden or explicitly deleted here).
	 * Defaults to `false` so per-request SSR registries stay fully isolated.
	 */
	inheritDefaults?: boolean;
};

export type FilterRegistryInitial =
	| FilterRegistry
	| Record<string, FilterFunction>
	| Iterable<readonly [string, FilterFunction]>;

export interface FilterRegistry {
	add(filterKey: string, filterFunction: FilterFunction): void;
	get(filterKey: string): FilterFunction | undefined;
	has(filterKey: string): boolean;
	delete(filterKey: string): boolean;
	entries(): IterableIterator<[string, FilterFunction]>;
	clone(options?: FilterRegistryOptions): FilterRegistry;
	/**
	 * Monotonic registration-change counter. Changes whenever a filter function
	 * resolvable through this registry is added or deleted (including changes
	 * to the default registry when `inheritDefaults` is enabled). Memoized
	 * selectors use it together with the registry identity to invalidate
	 * cached filter results.
	 */
	getVersion(): number;
}

export type FilterRegistryScopeResolver = () => FilterRegistry | undefined;
