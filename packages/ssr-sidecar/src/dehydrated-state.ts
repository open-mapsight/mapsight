/**
 * Opt-in dehydrated-state trimming for `@mapsight/ssr-sidecar`.
 *
 * Strips derived `featureSources.*.ids` and `featureSources.*.featuresById`
 * indexes that `@mapsight/core` >= 14.3.0 rebuilds deterministically from
 * `data` during store initialization before React hydration captures
 * `serverState`.
 *
 * Defaults to OFF so hosts with older browser bundles (`@mapsight/core` < 14.3.0)
 * keep receiving full dehydrated snapshots until they opt in.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Parse `MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE` (opt-in, default `false`).
 */
export function parseTrimDehydratedState(
	value: boolean | string | undefined,
): boolean {
	if (value === undefined) {
		return false;
	}
	if (typeof value === "boolean") {
		return value;
	}
	const normalized = value.trim().toLowerCase();
	if (normalized === "" || normalized === "false" || normalized === "0") {
		return false;
	}
	if (normalized === "true" || normalized === "1") {
		return true;
	}
	throw new Error(
		`Invalid MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE "${value}": expected true, false, 1, or 0`,
	);
}

function canRebuildSourceIndexes(source: Record<string, unknown>): boolean {
	if (!Object.hasOwn(source, "data")) {
		return false;
	}
	if (source.data === null) {
		return true;
	}
	return isRecord(source.data) && Array.isArray(source.data.features);
}

/**
 * Return a shallow copy of `state` without derived `featureSources.*.ids` and
 * `featureSources.*.featuresById` indexes.
 *
 * Leaves all other slices, source `data` (including `combined` collections),
 * `featuresKey`, `featuresCount`, `isLoading`, `error`, `dataHistory`, and
 * `__mapsightSsrSnapshot` intact. Never mutates `state`.
 */
export function trimDehydratedState<T>(state: T): T {
	if (!isRecord(state) || !isRecord(state.featureSources)) {
		return state;
	}

	let nextSources: Record<string, unknown> = state.featureSources;
	for (const [id, source] of Object.entries(state.featureSources)) {
		if (
			!isRecord(source) ||
			(!Object.hasOwn(source, "ids") &&
				!Object.hasOwn(source, "featuresById")) ||
			!canRebuildSourceIndexes(source)
		) {
			continue;
		}
		if (nextSources === state.featureSources) {
			nextSources = {...state.featureSources};
		}
		const trimmed = {...source};
		delete trimmed.ids;
		delete trimmed.featuresById;
		nextSources[id] = trimmed;
	}

	if (nextSources === state.featureSources) {
		return state;
	}
	return {...state, featureSources: nextSources};
}

/**
 * Index of the closing `>` of the root opening element, ignoring `>` inside
 * quoted attribute values (e.g. HTML attribution strings in JSON state).
 * Uses `indexOf` to skip over large quoted attribute values in native code.
 */
function findOpeningTagEnd(html: string): number {
	const trimmedStart = html.search(/\S/);
	if (trimmedStart === -1 || !/^<[A-Za-z]/.test(html.slice(trimmedStart))) {
		return -1;
	}
	for (let i = trimmedStart + 1; i < html.length; i++) {
		const ch = html[i];
		if (ch === '"' || ch === "'") {
			const close = html.indexOf(ch, i + 1);
			if (close === -1) {
				return -1;
			}
			i = close;
			continue;
		}
		if (ch === ">") {
			return i;
		}
	}
	return -1;
}

const dehydratedAttrPattern =
	/(\sdata-dehydrated-state=)(?:"([^"]*)"|'([^']*)')/;

function replaceDehydratedStateAttr(
	html: string,
	tagEnd: number,
	match: RegExpExecArray,
	trimmedState: unknown,
): string {
	const nextJson = JSON.stringify(trimmedState);
	if (nextJson === undefined) {
		return html;
	}
	const prefix = match[1]!;
	const quote = match[2] !== undefined ? '"' : "'";
	const replacement = `${prefix}${quote}${escapeHtmlAttr(nextJson)}${quote}`;
	return (
		html.slice(0, match.index) +
		replacement +
		html.slice(match.index + match[0].length, tagEnd + 1) +
		html.slice(tagEnd + 1)
	);
}

/**
 * Trim redundant derived indexes inside the root element's
 * `data-dehydrated-state` attribute, preserving quote style, all other
 * attributes, and all inner HTML byte-for-byte.
 */
export function trimDehydratedStateInFragment(html: string): string {
	const tagEnd = findOpeningTagEnd(html);
	if (tagEnd === -1) {
		return html;
	}
	const opening = html.slice(0, tagEnd + 1);
	const match = dehydratedAttrPattern.exec(opening);
	if (!match) {
		return html;
	}
	const encoded = match[2] ?? match[3]!;
	let parsed: unknown;
	try {
		parsed = JSON.parse(decodeHtmlAttr(encoded));
	} catch {
		return html;
	}
	const trimmed = trimDehydratedState(parsed);
	if (trimmed === parsed) {
		return html;
	}
	return replaceDehydratedStateAttr(html, tagEnd, match, trimmed);
}

export function trimNormalizedRenderResult(
	result: {
		html: string;
		state: unknown;
	},
	stateFromFragment = false,
): {html: string; state: unknown} {
	const trimmedState = trimDehydratedState(result.state);
	if (stateFromFragment) {
		// State was already parsed from the fragment attribute: avoid decoding
		// and parsing the attribute JSON a second time.
		if (trimmedState === result.state) {
			return result;
		}
		const tagEnd = findOpeningTagEnd(result.html);
		if (tagEnd === -1) {
			return {html: result.html, state: trimmedState};
		}
		const match = dehydratedAttrPattern.exec(
			result.html.slice(0, tagEnd + 1),
		);
		if (!match) {
			return {html: result.html, state: trimmedState};
		}
		return {
			html: replaceDehydratedStateAttr(
				result.html,
				tagEnd,
				match,
				trimmedState,
			),
			state: trimmedState,
		};
	}
	return {
		html: trimDehydratedStateInFragment(result.html),
		state: trimmedState,
	};
}

const htmlEntities: Record<string, string> = {
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
	"&lt;": "<",
	"&gt;": ">",
	"&amp;": "&",
};

function decodeHtmlAttr(value: string): string {
	return value.replace(
		/&(?:quot|#39|apos|lt|gt|amp);/g,
		(entity) => htmlEntities[entity] ?? entity,
	);
}

function escapeHtmlAttr(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("'", "&#39;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
}
