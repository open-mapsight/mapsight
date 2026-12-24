function escapeRegExp(value: string): string {
	// $& means the whole matched string
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeRegExpReplace(value: string): string {
	return value.replace(/\$/g, "$$$$");
}

function splitHash(uri: string): [base: string, hash: string] {
	const hashIndex = uri.indexOf("#");
	return hashIndex === -1
		? [uri, ""]
		: [uri.slice(0, hashIndex), uri.slice(hashIndex)];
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
	const [base] = splitHash(uri);
	const match = new RegExp(
		"(?:^|[?&])" + escapeRegExp(key) + "=(.*?)(?:&|$)",
		"i",
	).exec(base);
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
	const [base, hash] = splitHash(uri);
	const re = new RegExp("([?&])" + escapeRegExp(key) + "=.*?(&|$)", "i");

	return base.match(re)
		? base
				.replace(re, "$1") // remove key if exists
				.replace(/[?&]$/, "") + hash // remove trailing separator
		: uri;
}

/**
 * Set a value for a single key in query string
 *
 * @param uri uri to parse
 * @param key key to update or set
 * @param value new value to set. it will get transformed with encodeURIComponent()
 * @returns uri with the key and new value
 */
export function updateQueryStringParameter(
	uri: string,
	key: string,
	value: string,
): string {
	const [base, hash] = splitHash(uri);
	const encodedValue = encodeURIComponent(value);
	const re = new RegExp("([?&])" + escapeRegExp(key) + "=.*?(&|$)", "i");
	const separator = base.indexOf("?") !== -1 ? "&" : "?";
	const updated = base.match(re)
		? base.replace(
				re,
				"$1" +
					escapeRegExpReplace(key) +
					"=" +
					escapeRegExpReplace(encodedValue) +
					"$2",
			)
		: base + separator + key + "=" + encodedValue;
	return updated + hash;
}
