import {batchActions} from "redux-batched-actions";

import {mergeConfigAll} from "@mapsight/core/lib/base/actions";
import {
	deselectAll,
	selectExclusively,
} from "@mapsight/core/lib/feature-selections/actions";
import {isDevelopment} from "@mapsight/core/lib/helpers";
import {animate as animateMap} from "@mapsight/core/lib/map/actions";
import type {ActionOrThunk, State, ThunkAction} from "@mapsight/core/types";

import type {Extent} from "../config";
import {siteConfig} from "../config";
import type {View} from "../config/constants/app";
import {DETAILS_CONTENT_STATE_KEY} from "../config/constants/app";
import * as c from "../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
	FEATURE_SELECTION_SELECT,
} from "../config/feature/selections";
import {validateMapsightConfig} from "../config/schema/validate";
import type {TagFilterState} from "../filters/tag-filter";
import {updateQueryStringParameter} from "../helpers/query-string";
import {asSafeHttpHref} from "../helpers/safe-url";
import {pairedView} from "../helpers/view-pairing";
import {track} from "../tracking";
import type {
	FetchStateSlots,
	FetchTextState,
	FullUiState,
	MapsightUiFeature,
	MapsightUiFeatureId,
} from "../types";
import type {RootStateSlice} from "./selectors";
import {
	featureDetailsUrlSelector,
	isViewMobile,
	listUiOptionSelectionSelectionSelector,
	regionsSelector,
	viewSelector,
	viewToggleOptionsSelector,
} from "./selectors";
import {getServerThunkArgument} from "./server-details";

function ensureFullUrl(url: string) {
	let requestUrl = url.trim();
	if (
		typeof window === "undefined" &&
		requestUrl.startsWith("/") &&
		!requestUrl.startsWith("//")
	) {
		requestUrl = siteConfig.baseUrl.replace(/\/*$/, "") + requestUrl;
	}
	return requestUrl;
}

export function resetMapsightCore(config: Partial<State>) {
	const validatedConfig = isDevelopment()
		? validateMapsightConfig(config, {
				context: "resetMapsightCore",
				isPartial: true,
			})
		: config;

	return batchActions([
		deselectAll(c.FEATURE_SELECTIONS, FEATURE_SELECTION_HIGHLIGHT),
		deselectAll(c.FEATURE_SELECTIONS, FEATURE_SELECTION_PRESELECT),
		deselectAll(c.FEATURE_SELECTIONS, FEATURE_SELECTION_SELECT),
		mergeConfigAll(validatedConfig),
	]);
}

export const SET_VIEW = "SET_VIEW";

export function setView(value: View) {
	return {
		type: SET_VIEW,
		value: value,
	};
}

/**
 * Switch to the other view like the built-in button: between `desktop` and
 * `fullscreen`, or between `mobile` and `mapOnly`.
 */
export function toggleView(): ThunkAction {
	return (dispatch, getState) => {
		const state = getState() as RootStateSlice;
		const view = viewSelector(state);
		dispatch(setView(pairedView(view)));
		if (
			viewToggleOptionsSelector(state)?.deselectFeaturesOnToggle &&
			isViewMobile(view)
		) {
			dispatch(
				deselectAll(c.FEATURE_SELECTIONS, FEATURE_SELECTION_SELECT),
			);
		}
	};
}

/** Clear hover and update the configured list selection in one dispatch. */
export function selectListFeature(id: MapsightUiFeatureId | null): ThunkAction {
	return (dispatch, getState) => {
		const selection = listUiOptionSelectionSelectionSelector(
			getState() as RootStateSlice,
		);
		dispatch(
			batchActions([
				deselectAll(c.FEATURE_SELECTIONS, FEATURE_SELECTION_HIGHLIGHT),
				id === null
					? deselectAll(c.FEATURE_SELECTIONS, selection)
					: selectExclusively(
							c.FEATURE_SELECTIONS,
							selection,
							String(id),
						),
			]),
		);
	};
}

export const SET_LIST_VISIBLE = "SET_LIST_VISIBLE";

export function setListVisible(value: boolean) {
	return {
		type: SET_LIST_VISIBLE,
		value: value,
	};
}

export const SET_USER_PREFERENCE_LIST_VISIBLE = "SET_LIST_IS_VISIBLE";

// Das setzt die User-Preferenz für die Listenspalte in Fullscreen
// es gibt noch state[FEATURE_LIST][visible], die die Sicherbarkeit der Liste an sich steuert
export function setListPreferVisible(value: boolean) {
	return {
		type: SET_USER_PREFERENCE_LIST_VISIBLE,
		value: value,
	};
}

export const SET_LIST_SCROLL_ON_PRESELECTION =
	"SET_LIST_SCROLL_ON_PRESELECTION";

export function setListScrollOnPreselection(value: boolean) {
	return {
		type: SET_LIST_SCROLL_ON_PRESELECTION,
		value: value,
	};
}

export const SET_LIST_SELECTION_BEHAVIOR = "SET_LIST_SELECTION_BEHAVIOR";

export function setListSelectionBehavior(
	value: Partial<FullUiState["list"]["selectionBehavior"]>,
) {
	return {
		type: SET_LIST_SELECTION_BEHAVIOR,
		value: value,
	};
}

export const SET_LIST_SELECTION_BEHAVIOR_SELECTION =
	"SET_LIST_SELECTION_BEHAVIOR_SELECTION";

export function setListSelectionBehaviorSelection(
	value: FullUiState["list"]["selectionBehaviorSelection"],
) {
	return {
		type: SET_LIST_SELECTION_BEHAVIOR_SELECTION,
		value: value,
	};
}

export const SET_LIST_SELECT_ON_CLICK = "SET_LIST_SELECT_ON_CLICK";

export function setListSelectOnClick(value: boolean) {
	return {
		type: SET_LIST_SELECT_ON_CLICK,
		value: value,
	};
}

export const SET_LIST_HIGHLIGHT_ON_MOUSE = "SET_LIST_HIGHLIGHT_ON_MOUSE";

export function setListHighlightOnMouse(value: boolean) {
	return {
		type: SET_LIST_HIGHLIGHT_ON_MOUSE,
		value: value,
	};
}

export const SET_LIST_INTEGRATED = "SET_LIST_INTEGRATED";

export function setListIntregrated(integratedList: boolean) {
	return {
		type: SET_LIST_INTEGRATED,
		value: integratedList,
	};
}

export const SET_LIST_FILTER_CONTROL = "SET_LIST_FILTER_CONTROL";

export function setListFilterControl(showFilterControl: boolean) {
	return {
		type: SET_LIST_FILTER_CONTROL,
		value: showFilterControl,
	};
}

export const SET_LIST_SORT_CONTROL = "SET_LIST_SORT_CONTROL";

export function setListSortControl(showSortControl: boolean) {
	return {
		type: SET_LIST_SORT_CONTROL,
		value: showSortControl,
	};
}

export const SET_LIST_CYCLING_CONTROL = "SET_LIST_CYCLING_CONTROL";

export function setListCyclingControl(showCyclingControl: boolean) {
	return {
		type: SET_LIST_CYCLING_CONTROL,
		value: showCyclingControl,
	};
}

export const SET_TIME_FILTER_VISIBLE = "SET_TIME_FILTER_VISIBLE";

export function setTimeFilterVisible(value: boolean) {
	return {
		type: SET_TIME_FILTER_VISIBLE,
		value: value,
	};
}

export const SET_TAG_FILTER_CONTROL = "SET_TAG_FILTER_CONTROL";

export function setTagFilterControl(
	show: boolean,
	featureSourcesControllerName: string,
	featureSourceId: string,
	tagSwitcherOptions?: Omit<
		Partial<FullUiState["tagSwitcher"]>,
		"show" | "featureSourcesControllerName" | "featureSourceId"
	>,
) {
	return {
		type: SET_TAG_FILTER_CONTROL,
		show: show,
		featureSourcesControllerName: featureSourcesControllerName,
		featureSourceId: featureSourceId,
		tagSwitcherOptions: tagSwitcherOptions,
	};
}

export const SET_LIST_PAGINATION_CONTROL = "SET_LIST_PAGINATION_CONTROL";

export function setListPaginationControl(show: boolean) {
	return {
		type: SET_LIST_PAGINATION_CONTROL,
		value: show,
	};
}

export const SET_MAP_VISIBLE = "SET_MAP_VISIBLE";

export function setMapVisible(value: boolean) {
	return {
		type: SET_MAP_VISIBLE,
		value: value,
	};
}

export const SET_MAP_IS_OUT_OF_VIEWPORT = "SET_MAP_IS_OUT_OF_VIEWPORT";

export function setMapIsOutOfViewport(value: boolean) {
	return {
		type: SET_MAP_IS_OUT_OF_VIEWPORT,
		value: value,
	};
}

export const TOGGLE_USER_PREFERENCE_LIST_VISIBLE = "TOGGLE_LIST_IS_VISIBLE";

export function toggleUserPreferenceListVisible() {
	return {type: TOGGLE_USER_PREFERENCE_LIST_VISIBLE};
}

export const SET_PAGE_TITLE_SHOW = "SET_PAGE_TITLE_SHOW";

export function setPageTitleShow(value: boolean) {
	return {
		type: SET_PAGE_TITLE_SHOW,
		value: value,
	};
}

export const SET_APP_TITLE = "SET_APP_TITLE";

export function setAppTitle(value: FullUiState["title"]) {
	return {
		type: SET_APP_TITLE,
		value: value,
	};
}

export const SET_META_TAGS = "SET_META_TAGS";

export function setMetaTags(value: FullUiState["metaTags"]) {
	return {
		type: SET_META_TAGS,
		value: value,
	};
}

export const SET_MINI_LEGEND_LAYER = "SET_MINI_LEGEND_LAYER";

export function setMiniLegendLayer(layerId: string | null) {
	return {
		type: SET_MINI_LEGEND_LAYER,
		value: layerId,
	};
}

export const SET_VIEW_BREAKPOINTS = "SET_VIEW_BREAKPOI";

export function setViewBreakpoints(value: FullUiState["viewBreakpoints"]) {
	return {
		type: SET_VIEW_BREAKPOINTS,
		value: value,
	};
}

export const SET_LAST_LIST_SCROLL_POSITION = "SET_LAST_LIST_SCROLL_POSITION";

export function setLastListScrollPosition(
	scrollPosition: FullUiState["lastListScrollPosition"],
) {
	return {
		type: SET_LAST_LIST_SCROLL_POSITION,
		value: scrollPosition,
	};
}

export const FILTER_LIST_QUERY = "FILTER_LIST_QUERY";

export function filterListQuery(query: string | null): ThunkAction {
	return function (dispatch) {
		dispatch({
			type: FILTER_LIST_QUERY,
			query: query || "",
		});

		if (query) {
			dispatch(track({type: "search", source: "list", query}));
		}
	};
}

export const SORT_LIST = "SORT_LIST";

export function sortList(sorting: FullUiState["listSorting"]) {
	return {
		type: SORT_LIST,
		sorting: sorting,
	};
}

export const SET_LIST_ITEMS_PER_PAGE = "SET_LIST_ITEMS_PER_PAGE";

export function setListItemsPerPage(
	itemsPerPage: FullUiState["list"]["itemsPerPage"],
) {
	return {
		type: SET_LIST_ITEMS_PER_PAGE,
		value: itemsPerPage,
	};
}

export const LIST_PAGE_SET = "LIST_PAGE_SET";

export function setListPage(page: FullUiState["listPage"]) {
	return {
		type: LIST_PAGE_SET,
		page: page,
	};
}

export function resetListPage() {
	return {
		type: LIST_PAGE_SET,
		page: 0,
	};
}

export const LIST_PAGE_NEXT = "LIST_PAGE_NEXT";

/**
 * Adds one to the stored page, also on the last page. If your control stays
 * enabled there, use `setListPage(page + 1)` with the `page` of the list state,
 * which is always a page that exists.
 */
export function nextListPage() {
	return {type: LIST_PAGE_NEXT};
}

export const LIST_PAGE_PREVIOUS = "LIST_PAGE_PREVIOUS";

export function previousListPage() {
	return {type: LIST_PAGE_PREVIOUS};
}

export const FETCH_TEXT_REQUEST = "FETCH_TEXT_REQUEST";
export const FETCH_TEXT_FAILURE = "FETCH_TEXT_FAILURE";
export const FETCH_TEXT_SUCCESS = "FETCH_TEXT_SUCCESS";
export const FETCH_TEXT_RESET = "FETCH_TEXT_RESET";

export function fetchTextRequest(key: string, url: string) {
	return {
		type: FETCH_TEXT_REQUEST,
		key: key,
		url: url,
	};
}

export function fetchTextFailure(key: string, error: unknown) {
	return {
		type: FETCH_TEXT_FAILURE,
		key: key,
		error: error,
	};
}

export function fetchTextSuccess(key: string, data: unknown) {
	return {
		type: FETCH_TEXT_SUCCESS,
		key: key,
		data: data,
	};
}

export type FETCH_TEXT_STATUS =
	| typeof FETCH_TEXT_STATUS_LOADING
	| typeof FETCH_TEXT_STATUS_ERROR
	| typeof FETCH_TEXT_STATUS_SUCCESS;

export const FETCH_TEXT_STATUS_LOADING = "loading";
export const FETCH_TEXT_STATUS_ERROR = "error";
export const FETCH_TEXT_STATUS_SUCCESS = "success";

/**
 * Loads a text document into the `app` state slot `key`. On the server, feature
 * details only come from the origins that the host allows. If a limit or the end
 * of the render keeps the server from loading them, the slot stays empty, so
 * that the browser loads them after hydration.
 */
export function fetchText(key: string, url: string): ThunkAction {
	return function (dispatch, getState, extraArgument) {
		const selectState = () =>
			((getState() as RootStateSlice).app as FetchStateSlots)[key] as
				FetchTextState | undefined;

		const safeUrl = asSafeHttpHref(url);
		if (!safeUrl) {
			dispatch(fetchTextReset(key));
			return;
		}

		// do not fetch again if already running
		const state = selectState();
		if (
			state?.url === safeUrl &&
			state.status === FETCH_TEXT_STATUS_LOADING
		) {
			return;
		}

		const server =
			key === DETAILS_CONTENT_STATE_KEY
				? getServerThunkArgument(extraArgument)
				: undefined;
		const renderSignal = server?.getRenderSignal?.();
		const load = server
			? server.loadDetailsOnServer(safeUrl, renderSignal)
			: // TODO: Fix this magic!
				() => fetch(ensureFullUrl(safeUrl)).then(readOkResponseText);
		if (!load) {
			if (state?.url) {
				dispatch(fetchTextReset(key));
			}
			return;
		}

		dispatch(fetchTextRequest(key, safeUrl));

		// At once, because the page is rendered right after this.
		renderSignal?.addEventListener("abort", () => {
			if (selectState()?.status === FETCH_TEXT_STATUS_LOADING) {
				dispatch(fetchTextReset(key));
			}
		});

		// A later render may already load the same address again.
		const isDiscarded = () =>
			renderSignal?.aborted || selectState()?.url !== safeUrl;

		// Do not dispatch from a catch, because that will also catch
		// any errors in the dispatch and resulting render,
		// causing a loop of 'Unexpected batch number' errors.
		// https://github.com/facebook/react/issues/6895
		load()
			.then(
				(data) => {
					// discard response if url changed
					if (isDiscarded()) {
						return;
					}

					dispatch(
						data === undefined
							? fetchTextReset(key)
							: fetchTextSuccess(key, data),
					);
				},
				(error: unknown) => {
					// discard response if url changed
					if (isDiscarded()) {
						return;
					}

					dispatch(fetchTextFailure(key, error));
				},
			)
			.catch((error: unknown) => {
				console.error(error);
			});
	};
}

function readOkResponseText(response: Response): Promise<string> {
	if (!response.ok) {
		return Promise.reject(new Error(`HTTP ${response.status}`));
	}
	return response.text();
}

export function fetchTextReset(key: string) {
	return {
		type: FETCH_TEXT_RESET,
		key: key,
	};
}

export const FETCH_JSON_REQUEST = "FETCH_JSON_REQUEST";
export const FETCH_JSON_FAILURE = "FETCH_JSON_FAILURE";
export const FETCH_JSON_SUCCESS = "FETCH_JSON_SUCCESS";
export const FETCH_JSON_RESET = "FETCH_JSON_RESET";

export function fetchJsonRequest(key: string, url: string) {
	return {
		type: FETCH_JSON_REQUEST,
		key: key,
		url: url,
	};
}

export function fetchJsonFailure(key: string, error: unknown) {
	return {
		type: FETCH_JSON_FAILURE,
		key: key,
		error: error,
	};
}

export function fetchJsonSuccess(key: string, data: unknown) {
	return {
		type: FETCH_JSON_SUCCESS,
		key: key,
		data: data,
	};
}

export function fetchJsonReset(key: string) {
	return {
		type: FETCH_JSON_RESET,
		key: key,
	};
}

export type FETCH_JSON_STATUS =
	| typeof FETCH_JSON_STATUS_LOADING
	| typeof FETCH_JSON_STATUS_ERROR
	| typeof FETCH_JSON_STATUS_SUCCESS;

export const FETCH_JSON_STATUS_LOADING = "loading";
export const FETCH_JSON_STATUS_ERROR = "error";
export const FETCH_JSON_STATUS_SUCCESS = "success";

export function fetchJson(key: string, url: string = key): ThunkAction {
	return (dispatch, getState) => {
		// do not fetch again if already running
		{
			const appState = getState().app as FetchStateSlots;
			if (
				appState[key]?.url === url &&
				appState[key].status === FETCH_JSON_STATUS_LOADING
			) {
				return;
			}
		}

		dispatch(fetchJsonRequest(key, url));

		const requestUrl = ensureFullUrl(url);

		const isStale = () => {
			const state = (getState().app as FetchStateSlots)[key];
			return !!state && state.url !== url;
		};

		// Do not dispatch from a catch, because that will also catch
		// any errors in the dispatch and resulting render,
		// causing a loop of 'Unexpected batch number' errors.
		// https://github.com/facebook/react/issues/6895
		fetch(requestUrl)
			.then(readOkResponseText)
			.then((data): unknown => JSON.parse(data))
			.then(
				(json) => {
					// discard response if url changed
					if (isStale()) {
						return;
					}

					dispatch(fetchJsonSuccess(key, json));
				},
				(error: unknown) => {
					// discard response if url changed
					if (isStale()) {
						return;
					}

					dispatch(fetchJsonFailure(key, error));
				},
			)
			.catch((error: unknown) => {
				console.error(error);
			});
	};
}

export const SEARCH = "SEARCH";

export const search = (query: string | null): ActionOrThunk =>
	query
		? (dispatch) => {
				dispatch(track({type: "search", source: "map", query}));

				const searchRequestUrl = updateQueryStringParameter(
					siteConfig.searchUrl,
					siteConfig.searchQueryParameter,
					query,
				); // FIXME Paul, is it ok, that query now gets transformed by encodeURI?
				dispatch({type: SEARCH, query: query});
				dispatch(fetchJson("searchResult", searchRequestUrl));
			}
		: {type: SEARCH, query: ""};

export const SELECT_SEARCH_RESULT = "SELECT_SEARCH_RESULT";

export const selectSearchResult = (feature: MapsightUiFeature) => ({
	type: SELECT_SEARCH_RESULT,
	feature: feature,
});

export const setFeatureDetailsUrl =
	(detailsUrl: string): ThunkAction =>
	(dispatch, getState) => {
		const safeUrl = asSafeHttpHref(detailsUrl);
		const currentUrl = featureDetailsUrlSelector(
			getState() as RootStateSlice,
		);
		if (safeUrl) {
			if (currentUrl !== safeUrl) {
				dispatch(fetchText(DETAILS_CONTENT_STATE_KEY, safeUrl));
			}
		} else if (currentUrl) {
			dispatch(fetchTextReset(DETAILS_CONTENT_STATE_KEY));
		}
	};

export const SET_TAG_VISIBLE = "SET_TAG_VISIBLE";

export const setTagVisible = (
	featureSourceId: string,
	tagGroup: string,
	tag: string,
	visible: boolean,
) => ({
	type: SET_TAG_VISIBLE,
	featureSourceId: featureSourceId,
	tagGroup: tagGroup,
	tag: tag,
	visible: visible,
});

export const SET_TAG_GROUP_VISIBLE = "SET_TAG_GROUP_VISIBLE";

export const setTagGroupVisible = (
	featureSourceId: string,
	tagGroup: string,
	visible: boolean,
) => ({
	type: SET_TAG_GROUP_VISIBLE,
	featureSourceId: featureSourceId,
	tagGroup: tagGroup,
	visible: visible,
});

export const REPLACE_TAG_FILTER = "REPLACE_TAG_FILTER";

/** Replaces the whole choice of tags and tag groups, for all feature sources. */
export const replaceTagFilter = ({
	visibleTags = {},
	visibleTagGroups = {},
}: Pick<TagFilterState, "visibleTags" | "visibleTagGroups">) => ({
	type: REPLACE_TAG_FILTER,
	visibleTags,
	visibleTagGroups,
});

export const HIDE_TAG_AND_TAG_GROUP = "HIDE_TAG_AND_TAG_GROUP";

export const hideTagAndTagGroup = () => ({
	type: HIDE_TAG_AND_TAG_GROUP,
});

export const SET_OVERLAY_MODAL_VISIBLE = "SET_OVERLAY_MODAL_VISIBLE";

export function setOverlayModalVisible(visible: boolean) {
	return {
		type: SET_OVERLAY_MODAL_VISIBLE,
		visible: visible,
	};
}

export const SET_SELECTED_REGION_ID = "MS_APP_SET_SELECTED_REGION_ID";

export function setSelectedRegionId(regionId: string | null) {
	return {
		type: SET_SELECTED_REGION_ID,
		payload: regionId,
	};
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export function setSelectedRegionIdAndAnimateMap(
	regionId: string | null,
): ActionOrThunk {
	if (regionId === null) {
		return setSelectedRegionId(regionId);
	}

	return (dispatch, getState) => {
		dispatch(setSelectedRegionId(regionId));

		// TODO: use `selectedRegionSelector`, not sure if it's safe to rely on the state
		// change here
		const regions = regionsSelector(getState() as RootStateSlice);

		if (
			regions &&
			typeof regions === "object" &&
			typeof regions[regionId] === "object" &&
			Array.isArray(regions[regionId].bounds) &&
			regions[regionId].bounds.length === 4
		) {
			dispatch(
				animateMap("map", {
					nearest: true,
					duration: 1000,
					easing: easeOut,
					bounds: regions[regionId].bounds as Extent,
				}),
			);
		}
	};
}
