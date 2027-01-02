import {
	type FilterRegistry,
	type FilterRegistryScopeResolver,
	createFilterRegistry,
	getFilterRegistryScopeResolver,
	runWithFilterRegistry,
	setFilterRegistryScopeResolver,
} from "@mapsight/core/lib/filter/selectors";

import de from "../helpers/i18n/de";
import en from "../helpers/i18n/en";
import type {SiteConfig} from "../types";

export const DEFAULT_LANGUAGE = "de";

export type MapsightSiteConfig = SiteConfig;

export type MapsightRuntimeScope = {
	/** Active document/UI language for this scope (defaults to `"de"`). */
	language: string;
	/** Isolated per-scope translation catalog (`language -> key -> text`). */
	dictionary: Record<string, Record<string, string>>;
	/** Isolated per-scope site configuration (`baseUrl`, `imagesUrl`, etc.). */
	siteConfig: MapsightSiteConfig;
	/** Optional isolated `@mapsight/core` filter registry for this scope. */
	filterRegistry?: FilterRegistry;
};

export type CreateMapsightRuntimeScopeOptions = {
	/** Initial language for this scope (defaults to `siteConfig.lang` or `"de"`). */
	language?: string;
	/** Additional or overriding translation catalogs merged into this scope's dictionary. */
	translations?: Record<string, Record<string, string>>;
	/** Site configuration overrides applied to a fresh clone of the default site config. */
	siteConfig?: Partial<MapsightSiteConfig>;
	/**
	 * Optional isolated `@mapsight/core` filter registry bound to this scope.
	 * Defaults to a fresh `createFilterRegistry(undefined, {inheritDefaults: true})`
	 * so per-request filter registrations never mutate global defaults while still
	 * seeing startup-registered default filters.
	 */
	filterRegistry?: FilterRegistry;
};

export type MapsightRuntimeScopeResolver = () =>
	MapsightRuntimeScope | undefined;

export function defaultTopOffsetForView(_view: string) {
	return 0;
}

/**
 * Create a fresh, isolated copy of the default site configuration.
 */
export function createDefaultSiteConfig(
	overrides?: Partial<MapsightSiteConfig>,
): MapsightSiteConfig {
	const config: MapsightSiteConfig = {
		baseUrl: "//set this for server based rendering//",
		imagesUrl: "/images/",
		searchUrl: "/poi-search-api/",
		searchQueryParameter: "query",
		topOffsetForView: defaultTopOffsetForView,
	};
	if (overrides) {
		if (overrides.baseUrl !== undefined) {
			config.baseUrl = overrides.baseUrl;
		}
		if (overrides.imagesUrl !== undefined) {
			config.imagesUrl = overrides.imagesUrl;
		}
		if (overrides.searchUrl !== undefined) {
			config.searchUrl = overrides.searchUrl;
		}
		if (overrides.searchQueryParameter !== undefined) {
			config.searchQueryParameter = overrides.searchQueryParameter;
		}
		if (overrides.topOffsetForView !== undefined) {
			config.topOffsetForView = overrides.topOffsetForView;
		}
		if (overrides.lang !== undefined) {
			config.lang = overrides.lang;
		}
	}
	return config;
}

/**
 * Create a fresh shallow-cloned translation dictionary seeded from the built-in
 * `de` and `en` catalogs (never sharing mutable references with the module defaults).
 */
export function createBaseDictionary(
	translations?: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> {
	const dictionary: Record<string, Record<string, string>> = {
		de: {...de},
		en: {...en},
	};
	if (translations) {
		for (const [language, entries] of Object.entries(translations)) {
			dictionary[language] = {
				...dictionary[language],
				...entries,
			};
		}
	}
	return dictionary;
}

const defaultSiteConfig: MapsightSiteConfig = createDefaultSiteConfig();

const runtimeScopeStack: Array<MapsightRuntimeScope> = [];
let runtimeScopeResolver: MapsightRuntimeScopeResolver | null = null;
let installedFilterRegistryBridge: FilterRegistryScopeResolver | null = null;
let previousFilterRegistryResolver: FilterRegistryScopeResolver | null = null;

/**
 * Create an isolated per-request / per-instance runtime scope containing its own
 * language, translation dictionary, `siteConfig`, and isolated `filterRegistry`
 * (by default inheriting startup-registered default filters without mutating them).
 */
export function createMapsightRuntimeScope(
	options: CreateMapsightRuntimeScopeOptions = {},
): MapsightRuntimeScope {
	const language =
		options.language ?? options.siteConfig?.lang ?? DEFAULT_LANGUAGE;
	return {
		language,
		dictionary: createBaseDictionary(options.translations),
		siteConfig: createDefaultSiteConfig(options.siteConfig),
		filterRegistry:
			options.filterRegistry ??
			createFilterRegistry(undefined, {inheritDefaults: true}),
	};
}

/**
 * Return the currently active `MapsightRuntimeScope`, if any:
 * 1. Innermost active `runWithMapsightRuntime` scope
 * 2. Resolver configured via `setMapsightRuntimeScopeResolver` (e.g. Node ALS)
 * 3. `undefined` when running against module-level defaults
 */
export function getActiveMapsightRuntimeScope():
	MapsightRuntimeScope | undefined {
	if (runtimeScopeStack.length > 0) {
		return runtimeScopeStack[runtimeScopeStack.length - 1];
	}
	return runtimeScopeResolver?.();
}

/**
 * Execute `fn` synchronously with `scope` active for i18n, `siteConfig`, and
 * (when `scope.filterRegistry` is provided) `@mapsight/core` filter resolution.
 * Safe for nested/re-entrant calls; always restores the previous scope in `finally`.
 *
 * Note: Because JavaScript cannot propagate a synchronous stack across `await`
 * boundaries or React streaming chunks, SSR hosts that call imperative APIs
 * (`registerTranslations`, `translate`, `siteConfig`, `addFilterFunction`) across
 * `await` or inside async plugins should ALSO install an `AsyncLocalStorage`-backed
 * resolver via {@link setMapsightRuntimeScopeResolver}.
 */
export function runWithMapsightRuntime<T>(
	scope: MapsightRuntimeScope,
	fn: () => T,
): T {
	runtimeScopeStack.push(scope);
	try {
		if (scope.filterRegistry) {
			return runWithFilterRegistry(scope.filterRegistry, fn);
		}
		return fn();
	} finally {
		runtimeScopeStack.pop();
	}
}

/**
 * Register a runtime-agnostic scope resolver (for example backed by Node's
 * `AsyncLocalStorage` in an SSR host) so concurrent async renders, async plugin
 * hooks, and streaming SSR resolve their per-request `MapsightRuntimeScope`
 * (including `filterRegistry`) across `await` boundaries with zero `node:*`
 * imports in browser/React-Native bundles.
 *
 * Pass `null` to clear; if a `@mapsight/core` filter-registry resolver was
 * installed before this bridge took ownership (and this bridge still owns the
 * core slot), that previous core resolver is restored.
 */
export function setMapsightRuntimeScopeResolver(
	resolver: MapsightRuntimeScopeResolver | null,
): void {
	runtimeScopeResolver = resolver;
	if (resolver) {
		const currentCoreResolver = getFilterRegistryScopeResolver();
		if (
			installedFilterRegistryBridge === null ||
			currentCoreResolver !== installedFilterRegistryBridge
		) {
			previousFilterRegistryResolver = currentCoreResolver;
		}
		const fallbackCoreResolver = previousFilterRegistryResolver;
		const bridge: FilterRegistryScopeResolver = () =>
			runtimeScopeResolver?.()?.filterRegistry ??
			fallbackCoreResolver?.();
		installedFilterRegistryBridge = bridge;
		setFilterRegistryScopeResolver(bridge);
	} else {
		const shouldRestore =
			installedFilterRegistryBridge !== null &&
			getFilterRegistryScopeResolver() === installedFilterRegistryBridge;
		const priorResolver = previousFilterRegistryResolver;
		installedFilterRegistryBridge = null;
		previousFilterRegistryResolver = null;
		if (shouldRestore) {
			setFilterRegistryScopeResolver(priorResolver);
		}
	}
}

/**
 * Return the currently installed runtime scope resolver, or `null` if none is set.
 */
export function getMapsightRuntimeScopeResolver(): MapsightRuntimeScopeResolver | null {
	return runtimeScopeResolver;
}

/**
 * Return the module-level default `siteConfig` backing store (used when no
 * `MapsightRuntimeScope` is active).
 */
export function getDefaultSiteConfig(): MapsightSiteConfig {
	return defaultSiteConfig;
}

/**
 * Return the active `siteConfig` (the active `MapsightRuntimeScope`'s
 * `siteConfig` if inside a scope, otherwise the module-level default).
 */
export function getSiteConfig(): MapsightSiteConfig {
	return getActiveMapsightRuntimeScope()?.siteConfig ?? defaultSiteConfig;
}

/**
 * Apply partial updates to the active `siteConfig` (the active
 * `MapsightRuntimeScope`'s `siteConfig` if inside a scope, otherwise the
 * module-level default).
 */
export function setSiteConfig(
	partial: Partial<MapsightSiteConfig>,
): MapsightSiteConfig {
	const target = getSiteConfig();
	if (partial.baseUrl !== undefined) {
		target.baseUrl = partial.baseUrl;
	}
	if (partial.imagesUrl !== undefined) {
		target.imagesUrl = partial.imagesUrl;
	}
	if (partial.searchUrl !== undefined) {
		target.searchUrl = partial.searchUrl;
	}
	if (partial.searchQueryParameter !== undefined) {
		target.searchQueryParameter = partial.searchQueryParameter;
	}
	if (partial.topOffsetForView !== undefined) {
		target.topOffsetForView = partial.topOffsetForView;
	}
	if ("lang" in partial) {
		target.lang = partial.lang;
	}
	return target;
}
