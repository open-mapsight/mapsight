import {layerIdsExternalSwitcherSelector} from "@mapsight/core/lib/map/state-selectors";

import {VIEW_MOBILE} from "../config/constants/app";
import * as c from "../config/constants/controllers";
import {DEFAULT_LIST_PAGINATION} from "../config/constants/list";
import type {UiState} from "../types";

/**
 * Default `app` slice for a Mapsight instance. Shared by
 * `createHeadlessMapsightStore` and `@mapsight/ui`'s `create()`.
 */
export const defaultHeadlessUiState: UiState = {
	isFullscreen: false,
	listQuery: "",
	listSorting: undefined,
	listDefaultSortingByFeatureSource: {},
	listPage: 0, // current page
	searchQuery: "",
	searchResult: {},
	searchResultSelectionFeatures: [],
	title: "",
	userPreferenceListVisible: true,
	mapIsOutOfViewport: false,

	// views
	view: VIEW_MOBILE, // mobile first
	viewBreakpoints: [],

	embeddedMap: false, // map is embedded which switch some behaviours which would be annoying
	searchInMap: true, // enable address search in map overlay

	pageTitle: {
		show: true, // show page title
	},
	tagSwitcher: {
		show: false, // turn on tag switcher which will filter
		featureSourceId: undefined,
		featureSourcesControllerName: c.FEATURE_SOURCES,
		toggleableGroups: false, // make group names (headers) buttons that toggle on/off groups
		sortTags: false, // sort tags with locale sort, but not the tagGroups. to sort tagGroups add all tagGroups to first feature entry (but with empty tags if the entry doesn't have tags for a tagGroup)
		display: "list", // "list" shows one row per tag, "chips" shows chips with counts, most frequent first
	},
	viewToggle: {
		show: true,
		deselectFeaturesOnToggle: true,
	},
	layerSwitcher: {
		show: {
			internal: true,
			external: false,
		},
		internal: {
			layerIdsSelector: undefined, // implied default: layer ids of layers viewed in internal Selector
			grouped: false,
			splitBaseLayers: false,
			collapsibleGroups: false,
		},
		external: {
			// FIXME: function in redux state?
			layerIdsSelector: layerIdsExternalSwitcherSelector as (
				state: object,
			) => string[],
			grouped: true,
			splitBaseLayers: false,
			collapsibleGroups: false,
		},
	},
	list: {
		selectionBehavior: {
			desktop: "scrollToMap", // always 'scrollToMap' for now
			// expandInList: inline details in the list
			// showInMapOnlyView: switch to mapOnly (details panel / sheet)
			// scrollToMap: keep list view, scroll map into view
			mobile: "expandInList",
		},
		detailsInList: false, // if true details will always be shown in list even if not on mobile
		showSelectedOnly: false, // don't show list entries, only show the selected one (need some other kind of communication, cyclingControl or icons on the map)
		highlightOnMouse: true, // highlights list item on mouse enter (and un-highlights on leave)
		selectOnClick: true, // select on click to selected list item
		deselectOnClick: false, // deselect on click to selected list item
		cyclingControl: false, // show a control to select next or previous list entry
		sortControl: true, // show sort control icon
		layerSwitcherControl: false, // show layer switcher as collapsible control in integrated list header
		tagSwitcherControl: false, // show tag switcher as collapsible control in integrated list header
		filterControl: true, // show filter box
		...DEFAULT_LIST_PAGINATION,
		stickyHeader: true, // make list header sticky?
		showVaryingListInfoOnly: true, // show info column only, if the contents vary (determined before list filter)
	},
	featureSelectionInfo: {
		stickyHeader: false, // make feature selection info header sticky?
		stuckHeaderHeight: 30, // px
	},
	regions: {},
	places: {},
};
