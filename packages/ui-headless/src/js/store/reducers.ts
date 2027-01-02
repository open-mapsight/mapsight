import type {Action, UnknownAction} from "@reduxjs/toolkit";

import reducers from "@mapsight/lib-redux/reducers/immutable-path";

import {
	VIEW_DESKTOP,
	VIEW_FULLSCREEN,
	VIEW_MAP_ONLY,
	VIEW_MOBILE,
} from "../config/constants/app";
import {TAG_FILTER} from "../config/constants/controllers";
import getPath from "../helpers/get-path";
import type {FetchStateSlots, UiState} from "../types";
import {
	FETCH_JSON_FAILURE,
	FETCH_JSON_REQUEST,
	FETCH_JSON_RESET,
	FETCH_JSON_STATUS_ERROR,
	FETCH_JSON_STATUS_LOADING,
	FETCH_JSON_STATUS_SUCCESS,
	FETCH_JSON_SUCCESS,
	FETCH_TEXT_FAILURE,
	FETCH_TEXT_REQUEST,
	FETCH_TEXT_RESET,
	FETCH_TEXT_STATUS_ERROR,
	FETCH_TEXT_STATUS_LOADING,
	FETCH_TEXT_STATUS_SUCCESS,
	FETCH_TEXT_SUCCESS,
	FILTER_LIST_QUERY,
	HIDE_TAG_AND_TAG_GROUP,
	LIST_PAGE_NEXT,
	LIST_PAGE_PREVIOUS,
	LIST_PAGE_SET,
	REPLACE_TAG_FILTER,
	SEARCH,
	SELECT_SEARCH_RESULT,
	SET_APP_TITLE,
	SET_LAST_LIST_SCROLL_POSITION,
	SET_LIST_CYCLING_CONTROL,
	SET_LIST_FILTER_CONTROL,
	SET_LIST_HIGHLIGHT_ON_MOUSE,
	SET_LIST_INTEGRATED,
	SET_LIST_ITEMS_PER_PAGE,
	SET_LIST_PAGINATION_CONTROL,
	SET_LIST_SCROLL_ON_PRESELECTION,
	SET_LIST_SELECTION_BEHAVIOR,
	SET_LIST_SELECTION_BEHAVIOR_SELECTION,
	SET_LIST_SELECT_ON_CLICK,
	SET_LIST_SORT_CONTROL,
	SET_LIST_VISIBLE,
	SET_MAP_IS_OUT_OF_VIEWPORT,
	SET_MAP_VISIBLE,
	SET_META_TAGS,
	SET_MINI_LEGEND_LAYER,
	SET_OVERLAY_MODAL_VISIBLE,
	SET_PAGE_TITLE_SHOW,
	SET_SELECTED_REGION_ID,
	SET_TAG_FILTER_CONTROL,
	SET_TAG_GROUP_VISIBLE,
	SET_TAG_VISIBLE,
	SET_TIME_FILTER_VISIBLE,
	SET_USER_PREFERENCE_LIST_VISIBLE,
	SET_VIEW,
	SET_VIEW_BREAKPOINTS,
	SORT_LIST,
	TOGGLE_USER_PREFERENCE_LIST_VISIBLE,
	type fetchJsonFailure,
	type fetchJsonRequest,
	type fetchJsonReset,
	type fetchJsonSuccess,
	type fetchTextFailure,
	type fetchTextRequest,
	type fetchTextReset,
	type fetchTextSuccess,
	type hideTagAndTagGroup,
	type nextListPage,
	type previousListPage,
	type replaceTagFilter,
	type selectSearchResult,
	type setAppTitle,
	type setLastListScrollPosition,
	type setListCyclingControl,
	type setListFilterControl,
	type setListHighlightOnMouse,
	type setListIntregrated,
	type setListItemsPerPage,
	type setListPage,
	type setListPaginationControl,
	type setListPreferVisible,
	type setListScrollOnPreselection,
	type setListSelectOnClick,
	type setListSelectionBehavior,
	type setListSelectionBehaviorSelection,
	type setListSortControl,
	type setListVisible,
	type setMapIsOutOfViewport,
	type setMapVisible,
	type setMetaTags,
	type setMiniLegendLayer,
	type setOverlayModalVisible,
	type setPageTitleShow,
	type setSelectedRegionId,
	type setTagFilterControl,
	type setTagGroupVisible,
	type setTagVisible,
	type setTimeFilterVisible,
	type setView,
	type setViewBreakpoints,
	type sortList,
	type toggleUserPreferenceListVisible,
} from "./actions";

type TypedAction<
	TType extends string,
	TCreator extends (...args: never[]) => {type: string},
> = Omit<ReturnType<TCreator>, "type"> & {type: TType};

type MapsightUiAppAction =
	| TypedAction<typeof SET_PAGE_TITLE_SHOW, typeof setPageTitleShow>
	| TypedAction<typeof SET_APP_TITLE, typeof setAppTitle>
	| TypedAction<typeof SET_META_TAGS, typeof setMetaTags>
	| TypedAction<typeof SET_MINI_LEGEND_LAYER, typeof setMiniLegendLayer>
	| TypedAction<typeof SET_VIEW, typeof setView>
	| TypedAction<typeof SET_LIST_VISIBLE, typeof setListVisible>
	| TypedAction<
			typeof SET_USER_PREFERENCE_LIST_VISIBLE,
			typeof setListPreferVisible
	  >
	| TypedAction<
			typeof SET_LIST_SCROLL_ON_PRESELECTION,
			typeof setListScrollOnPreselection
	  >
	| TypedAction<
			typeof SET_LIST_SELECTION_BEHAVIOR,
			typeof setListSelectionBehavior
	  >
	| TypedAction<
			typeof SET_LIST_SELECTION_BEHAVIOR_SELECTION,
			typeof setListSelectionBehaviorSelection
	  >
	| TypedAction<typeof SET_LIST_SELECT_ON_CLICK, typeof setListSelectOnClick>
	| TypedAction<
			typeof SET_LIST_HIGHLIGHT_ON_MOUSE,
			typeof setListHighlightOnMouse
	  >
	| TypedAction<typeof SET_LIST_INTEGRATED, typeof setListIntregrated>
	| TypedAction<typeof SET_LIST_FILTER_CONTROL, typeof setListFilterControl>
	| TypedAction<typeof SET_LIST_SORT_CONTROL, typeof setListSortControl>
	| TypedAction<typeof SET_LIST_CYCLING_CONTROL, typeof setListCyclingControl>
	| TypedAction<typeof SET_TAG_FILTER_CONTROL, typeof setTagFilterControl>
	| TypedAction<
			typeof SET_LIST_PAGINATION_CONTROL,
			typeof setListPaginationControl
	  >
	| TypedAction<typeof SET_LIST_ITEMS_PER_PAGE, typeof setListItemsPerPage>
	| TypedAction<typeof SET_MAP_VISIBLE, typeof setMapVisible>
	| TypedAction<
			typeof SET_MAP_IS_OUT_OF_VIEWPORT,
			typeof setMapIsOutOfViewport
	  >
	| TypedAction<
			typeof TOGGLE_USER_PREFERENCE_LIST_VISIBLE,
			typeof toggleUserPreferenceListVisible
	  >
	| TypedAction<
			typeof SET_LAST_LIST_SCROLL_POSITION,
			typeof setLastListScrollPosition
	  >
	| TypedAction<typeof SET_VIEW_BREAKPOINTS, typeof setViewBreakpoints>
	| TypedAction<typeof FETCH_TEXT_REQUEST, typeof fetchTextRequest>
	| TypedAction<typeof FETCH_TEXT_FAILURE, typeof fetchTextFailure>
	| TypedAction<typeof FETCH_TEXT_SUCCESS, typeof fetchTextSuccess>
	| TypedAction<typeof FETCH_TEXT_RESET, typeof fetchTextReset>
	| TypedAction<typeof FETCH_JSON_REQUEST, typeof fetchJsonRequest>
	| TypedAction<typeof FETCH_JSON_FAILURE, typeof fetchJsonFailure>
	| TypedAction<typeof FETCH_JSON_SUCCESS, typeof fetchJsonSuccess>
	| TypedAction<typeof FETCH_JSON_RESET, typeof fetchJsonReset>
	| {type: typeof FILTER_LIST_QUERY; query: string}
	| TypedAction<typeof SET_TIME_FILTER_VISIBLE, typeof setTimeFilterVisible>
	| TypedAction<typeof SELECT_SEARCH_RESULT, typeof selectSearchResult>
	| {type: typeof SEARCH; query: string}
	| TypedAction<typeof SORT_LIST, typeof sortList>
	| TypedAction<typeof LIST_PAGE_SET, typeof setListPage>
	| TypedAction<typeof LIST_PAGE_NEXT, typeof nextListPage>
	| TypedAction<typeof LIST_PAGE_PREVIOUS, typeof previousListPage>
	| TypedAction<
			typeof SET_OVERLAY_MODAL_VISIBLE,
			typeof setOverlayModalVisible
	  >
	| TypedAction<typeof SET_SELECTED_REGION_ID, typeof setSelectedRegionId>;

type MapsightUiTagFilterAction =
	| TypedAction<typeof SET_TAG_VISIBLE, typeof setTagVisible>
	| TypedAction<typeof SET_TAG_GROUP_VISIBLE, typeof setTagGroupVisible>
	| TypedAction<typeof REPLACE_TAG_FILTER, typeof replaceTagFilter>
	| TypedAction<typeof HIDE_TAG_AND_TAG_GROUP, typeof hideTagAndTagGroup>;

/** Request state that `fetchText` / `fetchJson` keep under `key`. */
const fetchSlot = (state: UiState, key: string) =>
	(state as FetchStateSlots)[key];

function determineView(state: UiState, isMobile: boolean) {
	const {
		view,
		viewDefaultDesktop = VIEW_DESKTOP,
		viewDefaultMobile = VIEW_MOBILE,
	} = state;

	if (view === VIEW_DESKTOP && isMobile) {
		return viewDefaultMobile; // desktop -> mobile
	}

	if (view === VIEW_MOBILE && !isMobile) {
		return viewDefaultDesktop; // mobile -> desktop
	}

	if (view === VIEW_FULLSCREEN && isMobile) {
		// fullscreen (desktop) -> mobile
		return viewDefaultDesktop === VIEW_DESKTOP
			? VIEW_MAP_ONLY
			: viewDefaultMobile;
	}

	if (view === VIEW_MAP_ONLY && !isMobile) {
		// mapOnly (mobile fullscreen) -> desktop
		return VIEW_FULLSCREEN;
	}

	return view;
}

function mapsightUiAppReducer(
	state: UiState = {},
	rawAction: UnknownAction,
): UiState {
	const action = rawAction as MapsightUiAppAction;
	switch (action.type) {
		case SET_PAGE_TITLE_SHOW:
			return {
				...state,
				pageTitle: {
					...state.pageTitle,
					show: action.value,
				},
			};
		case SET_APP_TITLE:
			return {...state, title: action.value};
		case SET_META_TAGS:
			return {...state, metaTags: action.value};
		case SET_MINI_LEGEND_LAYER:
			return {...state, miniLegendLayer: action.value};
		case SET_VIEW:
			return {...state, view: action.value};
		case SET_LIST_VISIBLE:
			return {
				...state,
				list: {
					...state.list,
					show: action.value,
				},
			};
		case SET_USER_PREFERENCE_LIST_VISIBLE:
			return {...state, userPreferenceListVisible: action.value};
		case SET_LIST_SCROLL_ON_PRESELECTION:
			return {
				...state,
				list: {
					...state.list,
					scrollToItemOnPreselect: action.value,
				},
			};
		case SET_LIST_SELECTION_BEHAVIOR:
			return {
				...state,
				list: {
					...state.list,
					selectionBehavior: {
						...state.list?.selectionBehavior,
						...action.value,
					},
				},
			};
		case SET_LIST_SELECTION_BEHAVIOR_SELECTION:
			return {
				...state,
				list: {
					...state.list,
					selectionBehaviorSelection: action.value,
				},
			};
		case SET_LIST_SELECT_ON_CLICK:
			return {
				...state,
				list: {
					...state.list,
					selectOnClick: action.value,
				},
			};
		case SET_LIST_HIGHLIGHT_ON_MOUSE:
			return {
				...state,
				list: {
					...state.list,
					highlightOnMouse: action.value,
				},
			};
		case SET_LIST_INTEGRATED:
			return {
				...state,
				list: {
					...state.list,
					integratedList: action.value,
				},
			};
		case SET_LIST_FILTER_CONTROL:
			return {
				...state,
				list: {
					...state.list,
					filterControl: action.value,
				},
			};
		case SET_LIST_SORT_CONTROL:
			return {
				...state,
				list: {
					...state.list,
					sortControl: action.value,
				},
			};
		case SET_LIST_CYCLING_CONTROL:
			return {
				...state,
				list: {
					...state.list,
					cyclingControl: action.value,
				},
			};
		case SET_TAG_FILTER_CONTROL:
			return {
				...state,
				tagFilter: {
					...state.tagFilter,
					featureSourceId: action.featureSourceId,
				},
				tagSwitcher: {
					...state.tagSwitcher,
					...action.tagSwitcherOptions,
					show: Boolean(
						action.featureSourcesControllerName &&
						action.featureSourceId &&
						action.show,
					),
					featureSourcesControllerName:
						action.featureSourcesControllerName,
					featureSourceId: action.featureSourceId,
				},
			};
		case SET_LIST_PAGINATION_CONTROL:
			return {
				...state,
				list: {
					...state.list,
					paginationControl: action.value,
				},
			};
		case SET_LIST_ITEMS_PER_PAGE:
			return {
				...state,
				list: {
					...state.list,
					itemsPerPage: action.value,
				},
			};
		case SET_MAP_VISIBLE:
			return {
				...state,
				map: {
					...state.map,
					show: action.value,
				},
			};
		case SET_MAP_IS_OUT_OF_VIEWPORT:
			return {...state, mapIsOutOfViewport: action.value};
		case TOGGLE_USER_PREFERENCE_LIST_VISIBLE:
			return {
				...state,
				userPreferenceListVisible: !state.userPreferenceListVisible,
			};
		case SET_LAST_LIST_SCROLL_POSITION:
			return {...state, lastListScrollPosition: action.value};
		case SET_VIEW_BREAKPOINTS:
			return {
				...state,
				// Switch between mobile/desktop
				view: determineView(state, action.value.indexOf("mobile") > -1),
				viewBreakpoints: action.value,
			};
		case FETCH_TEXT_REQUEST:
			return {
				...state,
				[action.key]: {
					url: action.url,
					status: FETCH_TEXT_STATUS_LOADING,
					data: fetchSlot(state, action.key)?.data, // keep data while loading?
					error: null,
					lastUpdate: null,
				},
			};
		case FETCH_TEXT_FAILURE:
			return {
				...state,
				[action.key]: {
					...fetchSlot(state, action.key),
					status: FETCH_TEXT_STATUS_ERROR,
					error: action.error,
					lastUpdate: Date.now(),
				},
			};
		case FETCH_TEXT_SUCCESS:
			return {
				...state,
				[action.key]: {
					...fetchSlot(state, action.key),
					status: FETCH_TEXT_STATUS_SUCCESS,
					error: null,
					data: action.data,
					lastUpdate: Date.now(),
				},
			};
		case FETCH_TEXT_RESET:
			return {
				...state,
				[action.key]: {
					url: null,
					status: null,
					data: null,
					error: null,
					lastUpdate: null,
				},
			};
		case FETCH_JSON_REQUEST:
			return {
				...state,
				[action.key]: {
					url: action.url,
					status: FETCH_JSON_STATUS_LOADING,
					data: fetchSlot(state, action.key)?.data, // keep data while loading?
					error: null,
					lastUpdate: null,
				},
			};
		case FETCH_JSON_FAILURE:
			return {
				...state,
				[action.key]: {
					...fetchSlot(state, action.key),
					status: FETCH_JSON_STATUS_ERROR,
					error: action.error,
					lastUpdate: Date.now(),
				},
			};
		case FETCH_JSON_SUCCESS:
			return {
				...state,
				[action.key]: {
					...fetchSlot(state, action.key),
					status: FETCH_JSON_STATUS_SUCCESS,
					error: null,
					data: action.data,
					lastUpdate: Date.now(),
				},
			};
		case FETCH_JSON_RESET:
			return {
				...state,
				[action.key]: {
					url: null,
					status: null,
					data: null,
					error: null,
					lastUpdate: null,
				},
			};
		case FILTER_LIST_QUERY:
			return {
				...state,
				listQuery: action.query,
				listQueryEpoch: (state.listQueryEpoch ?? 0) + 1,
			};
		case SET_TIME_FILTER_VISIBLE:
			return {
				...state,
				timeFilter: {
					...state.timeFilter,
					show: action.value,
				},
			};
		case SELECT_SEARCH_RESULT:
			return {
				...state,
				searchQuery: "",
				searchResultSelectionFeatures: [action.feature],
			};
		case SEARCH:
			return {
				...state,
				searchQuery: action.query,
			};
		case SORT_LIST:
			return {
				...state,
				listSorting: action.sorting,
			};
		case LIST_PAGE_SET:
			return {
				...state,
				listPage: action.page,
			};
		case LIST_PAGE_NEXT:
			return {
				...state,
				listPage: (state.listPage || 0) + 1,
			};
		case LIST_PAGE_PREVIOUS:
			return {
				...state,
				listPage: Math.max(0, (state.listPage || 0) - 1),
			};

		case SET_OVERLAY_MODAL_VISIBLE:
			return {
				...state,
				isOverlayModalVisible: action.visible,
			};

		case SET_SELECTED_REGION_ID:
			return {
				...state,
				selectedRegion: action.payload,
			};

		default:
			return state;
	}
}

function reduceSetGroupVisible(
	state: UiState,
	action: Action & {
		visible: boolean;
		featureSourceId: string;
		tagGroup: string;
	},
) {
	// TODO: Make exclusivity optional!
	if (action.visible) {
		// deselect tags in other groups
		state = reducers.set(state, {
			type: "set",
			path: ["visibleTags", action.featureSourceId],
			value: {
				[action.tagGroup]: getPath(
					state,
					["visibleTags", action.featureSourceId, action.tagGroup],
					{},
				),
			},
		}) as UiState;
	} else {
		state = reducers.set(state, {
			type: "set",
			path: ["visibleTags", action.featureSourceId, action.tagGroup],
			value: {},
		}) as UiState;
	}

	// select tag group exclusively
	state = reducers.set(state, {
		type: "set",
		path: ["visibleTagGroups", action.featureSourceId],
		value: {[action.tagGroup]: !!action.visible},
	}) as UiState;

	return state;
}

function mapsightUiTagFilterReducer(
	state: UiState = {},
	rawAction: UnknownAction,
): UiState {
	const action = rawAction as MapsightUiTagFilterAction;
	switch (action.type) {
		case SET_TAG_VISIBLE:
			// FIXME SET_TAG_VISIBLE ... setzt nicht nur die Stelle im Store sondern
			//  bewirkt eine neuberechnung des Filters. Der Timefilter wird bei dieser
			//  Berechnung _hier_ integriert. erzeugen bzw. anwenden der
			//  Filterfunktion des Time-Filter ggf. hierher verlegen.
			return reducers.set(state, {
				type: action.type,
				path: [
					"visibleTags",
					action.featureSourceId,
					action.tagGroup,
					action.tag,
				],
				value: action.visible,
			}) as UiState;

		case SET_TAG_GROUP_VISIBLE:
			return reduceSetGroupVisible(state, action);

		case REPLACE_TAG_FILTER:
			return {
				...state,
				visibleTags: action.visibleTags,
				visibleTagGroups: action.visibleTagGroups,
			} as UiState;

		case HIDE_TAG_AND_TAG_GROUP:
			return {};

		default:
			return state;
	}
}

export default {
	app: mapsightUiAppReducer,
	[TAG_FILTER]: mapsightUiTagFilterReducer,
};
