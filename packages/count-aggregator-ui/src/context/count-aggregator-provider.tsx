import {
	type ReactElement,
	type ReactNode,
	createContext,
	useContext,
} from "react";

import {
	type CountAggregatorLocale,
	type CountAggregatorTranslate,
	createTranslate,
	resolveCountAggregatorLocale,
} from "../lib/i18n.js";
import {getDocumentLocale, isDefined} from "../lib/utils.js";
import type {CountAggregatorAppConfig, CountAggregatorConfig} from "../types";

const CountAggregatorConfigContext =
	createContext<CountAggregatorConfig | null>(null);

export function CountAggregatorProvider({
	config,
	children,
}: {
	config: CountAggregatorConfig;
	children: ReactNode;
}): ReactElement {
	return (
		<CountAggregatorConfigContext.Provider value={config}>
			{children}
		</CountAggregatorConfigContext.Provider>
	);
}

export function useCountAggregatorConfig(): CountAggregatorConfig {
	const config = useContext(CountAggregatorConfigContext);

	if (config === null) {
		throw new Error(
			"useCountAggregatorConfig must be used within CountAggregatorProvider",
		);
	}

	return config;
}

export function useAppConfig(appId: string): CountAggregatorAppConfig {
	const config = useCountAggregatorConfig();
	const app = config.apps[appId];

	if (app === undefined) {
		throw new Error(
			`Unknown count-aggregator app "${appId}". Check CountAggregatorProvider config.`,
		);
	}

	return app;
}

export function useCountAggregatorI18n(): {
	locale: CountAggregatorLocale;
	t: CountAggregatorTranslate;
} {
	const config = useCountAggregatorConfig();
	const locale = resolveCountAggregatorLocale(config.locale);

	return {locale, t: createTranslate(locale, config.translations)};
}

/**
 * Locale for dates and numbers: `config.locale`, or else the language of the page. If both are the
 * same language, the region of the page counts, such as `en-GB` with its order of day and month.
 */
export function useFormatLocale(): string {
	const config = useCountAggregatorConfig();

	const pageLocale = getDocumentLocale();
	if (!isDefined(config.locale)) {
		return pageLocale;
	}

	const locale = resolveCountAggregatorLocale(config.locale);
	return new Intl.Locale(pageLocale).language === locale
		? pageLocale
		: locale;
}
