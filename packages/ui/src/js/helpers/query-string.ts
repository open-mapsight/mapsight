function escapeRegExp(value: string): string {
	// $& means the whole matched string
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeRegExpReplace(value: string): string {
	return value.replace(/\$/g, "$$$$");
}

function decodeQueryValue(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/**
 * Get value of a single query string parameter.
 *
 * @param uri uri to parse
 * @param key key to return value for
 * @returns decoded value, or the raw value when it is not valid percent-encoding
 */
export function getQueryStringParameter(
	uri: string,
	key: string,
): string | null {
	const match = new RegExp(
		"(?:^|[?&])" + escapeRegExp(key) + "=(.*?)(?:&|$)",
		"i",
	).exec(uri);
	return match?.[1] ? decodeQueryValue(match[1]) : null;
}

/**
 * Remove a single key-value-pair from query string
 *
 * @param uri uri to parse
 * @param key key to remove
 * @returns uri without key
 */
export function removeQueryStringParameter(uri: string, key: string): string {
	const re = new RegExp("([?&])" + escapeRegExp(key) + "=.*?(&|$)", "i");

	return uri.match(re)
		? uri
				.replace(re, "$1") // remove key if exists
				.replace(/[?&]$/, "") // remove trailing separator
		: uri;
}

/**
 * Set a value for a single key in query string
 *
 * @param uri uri to parse
 * @param key key to update or set
 * @param value new value to set. it will get transformed with encodeURI()
 * @returns uri with the key and new value
 */
export function updateQueryStringParameter(
	uri: string,
	key: string,
	value: string,
): string {
	value = encodeURI(value);
	const re = new RegExp("([?&])" + escapeRegExp(key) + "=.*?(&|$)", "i");
	const separator = uri.indexOf("?") !== -1 ? "&" : "?";
	return uri.match(re)
		? uri.replace(
				re,
				"$1" +
					escapeRegExpReplace(key) +
					"=" +
					escapeRegExpReplace(value) +
					"$2",
			)
		: uri + separator + key + "=" + value;
}
