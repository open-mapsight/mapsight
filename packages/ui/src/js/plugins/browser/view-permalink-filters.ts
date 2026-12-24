/**
 * The filters of the view permalink plugin. Each one reads and applies its part
 * of the state as a text, which the plugin percent-encodes as a whole.
 */
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";
import {featureSourceIdSelector} from "@mapsight/core/lib/list/selectors";
import type {ListState} from "@mapsight/core/lib/list/types";
import type {EnhancedStore, Feature} from "@mapsight/core/types";

import {observeState} from "@mapsight/lib-redux/observe-state";

import {
	FEATURE_LIST,
	FEATURE_SOURCES,
	TAG_FILTER,
	TIME_FILTER,
} from "../../config/constants/controllers";
import type {TagFilterState} from "../../filters/tag-filter";
import type {TimeFilterState} from "../../filters/time-filter";
import {FILTER_LIST_QUERY, replaceTagFilter} from "../../store/actions";
import type {UiState} from "../../types";

export type AddressFilter = {
	/** Empty while the filter is off, `null` if no text can represent it. */
	read(state: unknown): string | null;
	/**
	 * Returns `false`, without a change, if the text is malformed. `isLink`
	 * marks a text that may name things which do not exist (any more).
	 */
	apply(text: string, isLink: boolean): boolean;
	destroy?: () => void;
};

type FilterState = {
	app?: UiState;
	[TAG_FILTER]?: TagFilterState;
	[TIME_FILTER]?: TimeFilterState;
	[FEATURE_LIST]?: ListState;
	[key: string]: unknown;
};

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** The chosen tags of one group. */
export type TagChoice = {
	featureSourceId: string;
	group: string;
	/** The group itself is switched on, which any of its tags satisfies. */
	isGroupOn: boolean;
	tags: string[];
};

const isSameGroup = (a: TagChoice, b: TagChoice) =>
	a.featureSourceId === b.featureSourceId && a.group === b.group;

const GROUP_ON = "*";

const escapeName = (name: string) => name.replace(/[~,:;/]/g, "~$&");
const unescapeName = (text: string) => text.replace(/~([\s\S])/g, "$1");

/** Splits at every separator without a `~` in front. Keeps the escapes. */
function splitUnescaped(text: string, separator: string): string[] {
	const parts = [""];
	for (let i = 0; i < text.length; i++) {
		if (text[i] === separator) {
			parts.push("");
			continue;
		}
		if (text[i] === "~" && i + 1 < text.length) {
			parts[parts.length - 1] += text[i++]!;
		}
		parts[parts.length - 1] += text[i]!;
	}
	return parts;
}

/**
 * `group:tag,tag;group:tag`, sorted. Groups of another source than the default
 * one start with `source/`, and `*` stands for a group that is switched on.
 */
export function formatTagChoices(
	choices: TagChoice[],
	defaultSourceId?: string,
): string {
	return choices
		.map(({featureSourceId, group, isGroupOn, tags}) => {
			const source =
				featureSourceId === defaultSourceId
					? ""
					: `${escapeName(featureSourceId)}/`;
			const names = [...tags]
				.sort()
				.map((tag) => (tag === GROUP_ON ? "~*" : escapeName(tag)));
			if (isGroupOn) {
				names.unshift(GROUP_ON);
			}
			return `${source}${escapeName(group)}:${names.join(",")}`;
		})
		.sort()
		.join(";");
}

/** Skips parts that name no group. `null` if no part of a text names one. */
export function parseTagChoices(
	text: string,
	defaultSourceId?: string,
): TagChoice[] | null {
	const choices: TagChoice[] = [];
	for (const part of splitUnescaped(text, ";")) {
		const [name = "", ...rest] = splitUnescaped(part, ":");
		const [first = "", ...groupRest] = splitUnescaped(name, "/");
		const featureSourceId = groupRest.length
			? unescapeName(first)
			: defaultSourceId;
		if (!rest.length || featureSourceId === undefined) {
			continue;
		}
		const group = unescapeName(
			groupRest.length ? groupRest.join("/") : first,
		);
		const added = {featureSourceId, group, isGroupOn: false, tags: []};
		let choice = choices.find((other) => isSameGroup(other, added));
		if (!choice) {
			choice = added;
			choices.push(choice);
		}
		for (const tag of splitUnescaped(rest.join(":"), ",")) {
			if (tag === GROUP_ON) {
				choice.isGroupOn = true;
			} else if (!choice.tags.includes(unescapeName(tag))) {
				choice.tags.push(unescapeName(tag));
			}
		}
	}
	return text !== "" && !choices.length ? null : choices;
}

const namesOfTrue = (record: Record<string, boolean> | undefined) =>
	Object.keys(record ?? {}).filter((name) => record![name] === true);

function readTagChoices(filter: TagFilterState | undefined): TagChoice[] {
	const {visibleTags = {}, visibleTagGroups = {}} = filter ?? {};
	const sourceIds = new Set([
		...Object.keys(visibleTags),
		...Object.keys(visibleTagGroups),
	]);
	return [...sourceIds].flatMap((featureSourceId) => {
		const groupsOn = namesOfTrue(visibleTagGroups[featureSourceId]);
		const tagsByGroup = visibleTags[featureSourceId] ?? {};
		return [...new Set([...groupsOn, ...Object.keys(tagsByGroup)])]
			.map((group) => ({
				featureSourceId,
				group,
				isGroupOn: groupsOn.includes(group),
				tags: namesOfTrue(tagsByGroup[group]),
			}))
			.filter(({isGroupOn, tags}) => isGroupOn || tags.length);
	});
}

/** Names come from the address, so only define own properties. */
function toTagFilterState(choices: TagChoice[]) {
	const bySource = <T>(
		include: (choice: TagChoice) => boolean,
		value: (choice: TagChoice) => T,
	) => {
		const included = choices.filter(include);
		return Object.fromEntries(
			included.map(({featureSourceId}) => [
				featureSourceId,
				Object.fromEntries(
					included
						.filter(
							(choice) =>
								choice.featureSourceId === featureSourceId,
						)
						.map((choice) => [choice.group, value(choice)]),
				),
			]),
		);
	};
	return {
		visibleTags: bySource(
			({tags}) => tags.length > 0,
			({tags}) => Object.fromEntries(tags.map((tag) => [tag, true])),
		),
		visibleTagGroups: bySource(
			({isGroupOn}) => isGroupOn,
			() => true,
		),
	};
}

/**
 * `null` while features may still arrive. A combined source is filled after its
 * members and in steps, so ask the members.
 */
function getLoadedFeatures(
	sources: FeatureSourcesState,
	featureSourceId: string,
): Feature[] | null {
	if (!Object.hasOwn(sources, featureSourceId)) {
		return null;
	}
	const source = sources[featureSourceId];
	const members =
		source?.type === "combined"
			? (source.featureSourceNames ?? []).flatMap(
					(id) => sources[id] ?? [],
				)
			: [source];
	const isWaiting =
		source?.type === "combined" &&
		members.some(
			(member) => !member?.error && (member?.isLoading || !member?.data),
		);
	const features = members.flatMap((member) => member?.data?.features ?? []);
	return isWaiting || !features.length ? null : features;
}

function getTagsOfGroup(feature: Feature, group: string): unknown[] {
	const groups = feature.properties?.tagGroups as
		Record<string, {tags?: unknown[]} | null> | null | undefined;
	return (
		(groups && Object.hasOwn(groups, group) && groups[group]?.tags) || []
	);
}

/**
 * Drops from a choice what the link names and no feature has. Returns an array
 * for `flatMap`, which is empty if nothing is left.
 */
function dropUnknownTags(
	choice: TagChoice,
	features: Feature[],
	linked: TagChoice = choice,
): TagChoice[] {
	const known = new Set(
		features.flatMap((feature) => getTagsOfGroup(feature, choice.group)),
	);
	const tags = choice.tags.filter(
		(tag) => known.has(tag) || !linked.tags.includes(tag),
	);
	const isGroupOn = choice.isGroupOn && (known.size > 0 || !linked.isGroupOn);
	return isGroupOn || tags.length ? [{...choice, isGroupOn, tags}] : [];
}

/**
 * The choice in the tag filter. Tags of a link that no feature has are dropped,
 * since they would hide everything and no control could remove them. That can
 * only be decided once the features are there. `onDrop` is called with the
 * previous text if this changes the state later.
 */
export function createTagsFilter(
	store: EnhancedStore,
	onDrop: (previousText: string) => void,
): AddressFilter {
	const getState = () => store.getState() as FilterState;
	const getSources = (state: FilterState) =>
		(state[
			state.app?.tagSwitcher?.featureSourcesControllerName ??
				FEATURE_SOURCES
		] ?? {}) as FeatureSourcesState;

	const startState = getState();
	const defaultSourceId =
		startState.app?.tagSwitcher?.featureSourceId ??
		startState.app?.tagFilter?.featureSourceId ??
		featureSourceIdSelector(startState[FEATURE_LIST]);

	// Choices of the current link whose features are not there yet.
	let waiting: TagChoice[] = [];

	let lastFilter: TagFilterState | undefined;
	let lastText = "";
	const read = (state: unknown) => {
		const filter = (state as FilterState)[TAG_FILTER];
		if (filter !== lastFilter) {
			lastFilter = filter;
			lastText = formatTagChoices(
				readTagChoices(filter),
				defaultSourceId,
			);
		}
		return lastText;
	};

	const write = (choices: TagChoice[]) => {
		const text = formatTagChoices(choices, defaultSourceId);
		if (text !== read(getState())) {
			store.dispatch(replaceTagFilter(toTagFilterState(choices)));
		}
	};

	const stopObserving = observeState(
		store,
		(state) => getSources(state),
		(sources) => {
			const isLoaded = ({featureSourceId}: TagChoice) =>
				getLoadedFeatures(sources, featureSourceId) !== null;
			const arrived = waiting.filter(isLoaded);
			if (!arrived.length) {
				return;
			}
			waiting = waiting.filter((choice) => !arrived.includes(choice));

			// The choice may have changed since the link was applied.
			const before = read(getState());
			write(
				readTagChoices(getState()[TAG_FILTER]).flatMap((choice) => {
					const linked = arrived.find((other) =>
						isSameGroup(other, choice),
					);
					return linked
						? dropUnknownTags(
								choice,
								getLoadedFeatures(
									sources,
									choice.featureSourceId,
								) ?? [],
								linked,
							)
						: choice;
				}),
			);
			if (read(getState()) !== before) {
				onDrop(before);
			}
		},
	);

	return {
		read,
		apply(text, isLink) {
			let choices = parseTagChoices(text, defaultSourceId);
			if (!choices) {
				return false;
			}
			waiting = [];
			if (isLink) {
				const sources = getSources(getState());
				choices = choices.flatMap((choice) => {
					const {featureSourceId} = choice;
					const features = getLoadedFeatures(
						sources,
						featureSourceId,
					);
					if (features) {
						return dropUnknownTags(choice, features);
					}
					// Hosts can add the default source later on.
					if (
						featureSourceId !== defaultSourceId &&
						!Object.hasOwn(sources, featureSourceId)
					) {
						return [];
					}
					waiting.push(choice);
					return choice;
				});
			}
			write(choices);
			return true;
		},
		destroy: stopObserving,
	};
}

// ---------------------------------------------------------------------------
// List search
// ---------------------------------------------------------------------------

/** The text in the search field of the list. */
export function createListQueryFilter(store: EnhancedStore): AddressFilter {
	const read = (state: unknown) =>
		((state as FilterState).app?.listQuery ?? "").trim();
	return {
		read,
		apply(text) {
			if (text.trim() !== read(store.getState())) {
				// Not `filterListQuery`, which reports a search to analytics.
				store.dispatch({type: FILTER_LIST_QUERY, query: text});
			}
			return true;
		},
	};
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

const START_OF_DAY = "T00:00:00.000Z";
const END_OF_DAY = "T23:59:59.999Z";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_PATTERN =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function formatDate(
	date: string | null | undefined,
	timeOfDay: string,
): string | null {
	if (!date) {
		return "";
	}
	const value = new Date(date);
	if (Number.isNaN(value.getTime())) {
		return null;
	}
	const text = value.toISOString();
	if (!/^\d{4}-/.test(text)) {
		return null;
	}
	return text.endsWith(timeOfDay) ? text.slice(0, -timeOfDay.length) : text;
}

/** `null` for an open end, `undefined` if malformed. */
function parseDate(text: string, timeOfDay: string): string | null | undefined {
	if (text === "") {
		return null;
	}
	const isDate = DATE_PATTERN.test(text);
	if (!isDate && !DATE_TIME_PATTERN.test(text)) {
		return undefined;
	}
	const value = new Date(isDate ? text + timeOfDay : text);
	if (Number.isNaN(value.getTime())) {
		return undefined;
	}
	const date = value.toISOString();
	// Do not turn 31 June into 1 July.
	return isDate && !date.startsWith(text) ? undefined : date;
}

/**
 * `from/to`, where one of them can be missing. A date without a time includes
 * the whole day (UTC, like the time filter), at both ends.
 */
export function formatTimeRange(
	from: string | null | undefined,
	to: string | null | undefined,
): string | null {
	const fromText = formatDate(from, START_OF_DAY);
	const toText = formatDate(to, END_OF_DAY);
	if (fromText === null || toText === null) {
		return null;
	}
	return fromText || toText ? `${fromText}/${toText}` : "";
}

export function parseTimeRange(
	text: string,
): {fromDate: string | null; toDate: string | null} | null {
	if (text === "") {
		return {fromDate: null, toDate: null};
	}
	// A `+` in a parameter value is a space, so an offset arrives as one.
	const [from = "", to, ...rest] = text.replace(/ /g, "+").split("/");
	if (to === undefined || rest.length) {
		return null;
	}
	const fromDate = parseDate(from, START_OF_DAY);
	const toDate = parseDate(to, END_OF_DAY);
	return fromDate === undefined || toDate === undefined
		? null
		: {fromDate, toDate};
}

/** The dates of the time filter. */
export function createTimeRangeFilter(store: EnhancedStore): AddressFilter {
	const read = (state: unknown) => {
		// The date fields of the UI set `null` to clear a date.
		const {fromDate, toDate} = ((state as FilterState)[TIME_FILTER]
			?.options ?? {}) as {
			fromDate?: string | null;
			toDate?: string | null;
		};
		return formatTimeRange(fromDate, toDate);
	};
	return {
		read,
		apply(text) {
			const range = parseTimeRange(text);
			if (!range) {
				return false;
			}
			if (
				formatTimeRange(range.fromDate, range.toDate) !==
				read(store.getState())
			) {
				store.dispatch(mergeFilterOptions(TIME_FILTER, range));
			}
			return true;
		},
	};
}
