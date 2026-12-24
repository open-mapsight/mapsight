import {
	type ReactNode,
	createContext,
	createElement,
	useCallback,
	useContext,
} from "react";

import {
	getDocumentLanguage,
	translate as globalTranslate,
	translateWithDictionary,
} from "../helpers/i18n";
import {
	type MapsightRuntimeScope,
	type MapsightSiteConfig,
	getActiveMapsightRuntimeScope,
	getSiteConfig,
} from "./ssr-context";

export const MapsightRuntimeContext =
	createContext<MapsightRuntimeScope | null>(null);

export type MapsightRuntimeProviderProps = {
	scope: MapsightRuntimeScope;
	children?: ReactNode;
};

/**
 * Provide a per-request / per-instance `MapsightRuntimeScope` to descendant
 * React components without mutating module-level globals. Works identically on
 * server and client to avoid hydration mismatches.
 */
export function MapsightRuntimeProvider({
	scope,
	children,
}: MapsightRuntimeProviderProps) {
	return createElement(
		MapsightRuntimeContext.Provider,
		{value: scope},
		children,
	);
}

/**
 * Return the nearest `MapsightRuntimeScope` from React context, falling back to
 * the active sync/async runtime scope when rendered outside a provider (or
 * `undefined` if no scope is active).
 */
export function useMapsightRuntime(): MapsightRuntimeScope | undefined {
	return (
		useContext(MapsightRuntimeContext) ?? getActiveMapsightRuntimeScope()
	);
}

/**
 * Alias for {@link useMapsightRuntime}.
 */
export const useMapsightRuntimeScope = useMapsightRuntime;

/**
 * Return a `translate(key, language?)` function bound to the nearest
 * `MapsightRuntimeProvider` scope, falling back to the active runtime scope or
 * module defaults when rendered outside a provider.
 */
export function useTranslate(): (key: string, language?: string) => string {
	const contextScope = useContext(MapsightRuntimeContext);
	return useCallback(
		(key: string, language?: string) => {
			if (contextScope) {
				return translateWithDictionary(
					contextScope.dictionary,
					key,
					language ?? contextScope.language,
				);
			}
			return globalTranslate(key, language);
		},
		[contextScope],
	);
}

/**
 * Return the active document/UI language from the nearest
 * `MapsightRuntimeProvider` scope, falling back to `getDocumentLanguage()`
 * (active runtime scope or module default) when rendered outside a provider.
 */
export function useDocumentLanguage(): string {
	const contextScope = useContext(MapsightRuntimeContext);
	return contextScope ? contextScope.language : getDocumentLanguage();
}

/**
 * Return the active `MapsightSiteConfig` from the nearest
 * `MapsightRuntimeProvider` scope, falling back to `getSiteConfig()` when
 * rendered outside a provider.
 */
export function useSiteConfig(): MapsightSiteConfig {
	const contextScope = useContext(MapsightRuntimeContext);
	return contextScope ? contextScope.siteConfig : getSiteConfig();
}
