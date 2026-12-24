// TODO: https://www.npmjs.com/package/i18next ?
import {
	DEFAULT_LANGUAGE,
	createBaseDictionary,
	getActiveMapsightRuntimeScope,
} from "../../runtime/ssr-context";

// Never derive first-render text from the browser document or runtime locale.
// Hosts choose the same language on both sides via the lang plugin or setter.
let defaultDocumentLanguage = DEFAULT_LANGUAGE;

const DEFAULT_DICTIONARY: Record<
	string,
	Record<string, string>
> = createBaseDictionary();

// use this to make dictionary expandable/overwritable by clients
export function getDictionary() {
	return getActiveMapsightRuntimeScope()?.dictionary ?? DEFAULT_DICTIONARY;
}

/**
 * Merge host/app translation catalogs into the active UI dictionary.
 *
 * When invoked inside a `MapsightRuntimeScope`, only that scope's isolated
 * dictionary is updated (never the shared built-in catalogs or global default).
 * Later keys overwrite earlier ones for the same language. Prefer calling this
 * once during app bootstrap rather than mutating `getDictionary()` ad hoc.
 */
export function registerTranslations(
	messages: Record<string, Record<string, string>>,
) {
	const dictionary = getDictionary();
	for (const [language, languageTranslations] of Object.entries(messages)) {
		dictionary[language] = {
			...dictionary[language],
			...languageTranslations,
		};
	}
}

export function setDocumentLanguage(value: string) {
	const activeScope = getActiveMapsightRuntimeScope();
	if (activeScope) {
		activeScope.language = value;
		return;
	}
	defaultDocumentLanguage = value;
}

export function getDocumentLanguage() {
	return getActiveMapsightRuntimeScope()?.language ?? defaultDocumentLanguage;
}

/**
 * Pure translation lookup against a specific dictionary and language with the
 * standard regional -> base language -> German -> raw key fallback chain.
 */
export function translateWithDictionary(
	dictionary: Record<string, Record<string, string>>,
	key: string,
	language: string,
): string {
	return (
		dictionary[language]?.[key] ??
		dictionary[language.toLowerCase().replaceAll("_", "-")]?.[key] ??
		dictionary[
			language.toLowerCase().split(/[-_]/)[0] ?? DEFAULT_LANGUAGE
		]?.[key] ??
		dictionary[DEFAULT_LANGUAGE]?.[key] ??
		key
	);
}

/**
 * @param key key
 * @param language language
 * @returns translation
 */
export function translate(key: string, language?: string): string {
	const activeScope = getActiveMapsightRuntimeScope();
	const dictionary = activeScope?.dictionary ?? DEFAULT_DICTIONARY;
	const resolvedLanguage =
		language ?? activeScope?.language ?? defaultDocumentLanguage;
	return translateWithDictionary(dictionary, key, resolvedLanguage);
}
