import type {Selector} from "@reduxjs/toolkit";
import {createSelector} from "@reduxjs/toolkit";

import type {
	FeatureSelectionId,
	FeatureSelectionsState,
} from "@mapsight/core/lib/feature-selections/selectors";
import {
	createFeatureSelectionSelector,
	getFilteredFeatures,
} from "@mapsight/core/lib/feature-selections/selectors";
import {
	createTagsWithCountFromFeatureSourceSelector,
	findFeatureInFeatureSourcesById,
	mapFeaturesToFeatureSource,
} from "@mapsight/core/lib/feature-sources/selectors";
import type {
	FeatureSourceState,
	FeatureSourcesState,
} from "@mapsight/core/lib/feature-sources/types";
import {
	type FilterRegistry,
	getActiveFilterRegistry,
} from "@mapsight/core/lib/filter/selectors";
import {
	createListFeatureSelector,
	featureSourceIdSelector,
} from "@mapsight/core/lib/list/selectors";
import type {ListState} from "@mapsight/core/lib/list/types";
import type {MapState} from "@mapsight/core/lib/map/state";
import {visibleLayersWithMiniLegendsSelector} from "@mapsight/core/lib/map/state-selectors";
import type {UserGeolocationState} from "@mapsight/core/lib/user-geolocation/selectors";
import type {State} from "@mapsight/core/types";

import type {View} from "../config/constants/app";
import {
	DETAILS_CONTENT_STATE_KEY,
	VIEW_FULLSCREEN,
	VIEW_MAP_ONLY,
	VIEW_MOBILE,
} from "../config/constants/app";
import {
	FEATURE_LIST,
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
	MAP,
	TAG_FILTER,
	USER_GEOLOCATION,
} from "../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
	FEATURE_SELECTION_SELECT,
} from "../config/feature/selections";
import type {TagFilterState} from "../filters/tag-filter";
import type {
	FetchStateSlots,
	FetchTextState,
	LayerSwitcherConfigState,
	ListDefaultSortingConfig,
	ListDefaultSortingConfigByFeatureSource,
	MainPanelContentType,
	MainPanelContextOptions,
	MapsightUiFeature,
	MapsightUiPlacesData,
	RegionState,
	UiState,
} from "../types";
import {
	FETCH_JSON_STATUS_ERROR,
	FETCH_JSON_STATUS_LOADING,
	FETCH_JSON_STATUS_SUCCESS,
	FETCH_TEXT_STATUS_ERROR,
	FETCH_TEXT_STATUS_SUCCESS,
} from "./actions";

type SEARCH_STATUS =
	| typeof SEARCH_STATUS_INACTIVE
	| typeof SEARCH_STATUS_EMPTY
	| typeof SEARCH_STATUS_FOUND
	| typeof SEARCH_STATUS_LOADING
	| typeof SEARCH_STATUS_ERROR;

export const SEARCH_STATUS_INACTIVE = "inactive";
export const SEARCH_STATUS_EMPTY = "empty";
export const SEARCH_STATUS_FOUND = "found";
export const SEARCH_STATUS_LOADING = "loading";
export const SEARCH_STATUS_ERROR = "error";

export type RootStateSlice = {
	app: UiState;
	[TAG_FILTER]: TagFilterState;
	[MAP]?: MapState;
	[FEATURE_SOURCES]?: FeatureSourcesState;
};

export const viewSelector = (state: RootStateSlice) => state.app.view!;

export const isViewFullscreen = (view: View) => view === VIEW_FULLSCREEN;

/**
 * returns `true` if view is "mobile" or "mapOnly"
 */
export const isViewMobile = (view: View | undefined) =>
	view === VIEW_MOBILE || view === VIEW_MAP_ONLY;

export const isViewMapOnly = (view: View) => view === VIEW_MAP_ONLY;

export const isViewMobileOrMapOnlySelector: Selector<RootStateSlice, boolean> =
	createSelector(viewSelector, isViewMobile);
export const isViewMapOnlySelector: Selector<RootStateSlice, boolean> =
	createSelector(viewSelector, isViewMapOnly);
export const isFullscreenSelector: Selector<RootStateSlice, boolean> =
	createSelector(viewSelector, isViewFullscreen);

export const mapVisible = (state: RootStateSlice) =>
	state.app.map?.show ?? false;
export const listVisible = (state: RootStateSlice) =>
	state.app.list?.show ?? false;
export const timeFilterVisible = (state: RootStateSlice) =>
	state.app.timeFilter?.show ?? false;

export const mapAndListVisible: Selector<RootStateSlice, boolean> =
	createSelector([mapVisible, listVisible], (map, list) =>
		Boolean(map && list),
	);

export const viewBreakpointsSelector = (state: RootStateSlice) =>
	state.app.viewBreakpoints;

export const titleSelector = (state: RootStateSlice) => state.app.title;
export const isMapOutOfViewportSelector = (state: RootStateSlice) =>
	state.app.mapIsOutOfViewport;

export const regionsSelector = (state: RootStateSlice) => state.app.regions;

export const placesSelector = (state: RootStateSlice): MapsightUiPlacesData =>
	state.app.places as MapsightUiPlacesData;

export const lastListScrollPositionSelector = (state: RootStateSlice) =>
	state.app.lastListScrollPosition;
export const listSortingSelector = (state: RootStateSlice) =>
	state.app.listSorting;
export const listDefaultSortingByFeatureSourceSelector = (
	state: RootStateSlice,
): ListDefaultSortingConfigByFeatureSource =>
	(state.app.listDefaultSortingByFeatureSource ??
		{}) as ListDefaultSortingConfigByFeatureSource;
export const listQuerySelector = (state: RootStateSlice) => state.app.listQuery;
export const listQueryEpochSelector = (state: RootStateSlice) =>
	state.app.listQueryEpoch ?? 0;
export const listPageSelector = (state: RootStateSlice) =>
	state.app.listPage || 0;

const placesWithGeoLocationSelector: Selector<
	RootStateSlice,
	MapsightUiPlacesData
> = createSelector(
	[
		(state: State) => state[USER_GEOLOCATION] as UserGeolocationState,
		placesSelector,
	],
	(userGeolocation, places) =>
		userGeolocation.longitude != null && userGeolocation.latitude != null
			? {
					...places,
					geolocation: {
						title: "",
						x: userGeolocation.longitude,
						y: userGeolocation.latitude,
					},
				}
			: places
				? places
				: {},
);

const userGeolocationSelector = (state: State) =>
	state[USER_GEOLOCATION] as UserGeolocationState;

function resolveDefaultListSorting(
	defaultSorting: ListDefaultSortingConfig | undefined,
	userGeolocation: UserGeolocationState,
) {
	if (!defaultSorting || typeof defaultSorting.place !== "string") {
		return undefined;
	}

	const hasGeolocationCoordinates =
		userGeolocation.longitude !== undefined &&
		userGeolocation.latitude !== undefined;

	if (
		defaultSorting.preferGeolocation &&
		userGeolocation.isEnabled &&
		hasGeolocationCoordinates
	) {
		return "geolocation";
	}

	return defaultSorting.place;
}

/** User `listSorting` wins; otherwise optional per-feature-source defaults apply. */
export function effectiveListSortingSelector(
	state: RootStateSlice,
	featureSourceId?: string,
) {
	const userSorting = listSortingSelector(state);
	if (userSorting !== undefined) {
		return userSorting;
	}

	const defaultSorting = featureSourceId
		? listDefaultSortingByFeatureSourceSelector(state)[featureSourceId]
		: undefined;

	return resolveDefaultListSorting(
		defaultSorting,
		userGeolocationSelector(state),
	);
}

export const listFilterOptionsSelector = createSelector(
	[
		listQuerySelector,
		(state: RootStateSlice, featureSourceId?: string) =>
			effectiveListSortingSelector(state, featureSourceId),
		placesWithGeoLocationSelector,
	],
	(query, sorting, places) => ({
		query,
		sorting,
		places,
	}),
);

export const searchQuerySelector = (state: RootStateSlice) =>
	state.app.searchQuery;
export const searchResultSelector = (state: RootStateSlice) =>
	state.app.searchResult;
export const getSearchResultStatus = (searchResult?: UiState["searchResult"]) =>
	searchResult?.status;

const getSearchResultFeatures = (searchResult?: UiState["searchResult"]) =>
	(searchResult?.data?.features ?? []) as MapsightUiFeature[];
export const searchResultFeaturesSelector: Selector<
	RootStateSlice,
	MapsightUiFeature[]
> = createSelector(searchResultSelector, getSearchResultFeatures);

export const searchRenderFormSelector = (state: RootStateSlice) =>
	state.app.searchRenderForm !== false;

export const skipLinksSelector = (state: RootStateSlice) =>
	state.app.skipLinks === true;

export const haveSearchInMapSelector = (state: RootStateSlice) =>
	state.app.searchInMap;
export const isEmbeddedMapSelector = (state: RootStateSlice) =>
	state.app.embeddedMap;

const EMPTY_LIST_UI_OPTIONS = Object.freeze({}) as NonNullable<UiState["list"]>;
const EMPTY_LIST_SELECTION_BEHAVIOR = Object.freeze({}) as NonNullable<
	NonNullable<UiState["list"]>["selectionBehavior"]
>;

export const listUiOptionsSelector = (state: RootStateSlice) =>
	state.app.list || EMPTY_LIST_UI_OPTIONS;
export const listUiOptionDetailsSelector = (state: RootStateSlice) =>
	state.app.list?.detailsInList;
export const listUiOptionIntegratedSelector = (state: RootStateSlice) =>
	state.app.list?.integratedList;
export const listUiOptionSelectedOnlySelector = (state: RootStateSlice) =>
	state.app.list?.showSelectedOnly;

export const listUiOptionSelectionBehaviorSelector = (state: RootStateSlice) =>
	state.app.list?.selectionBehavior || EMPTY_LIST_SELECTION_BEHAVIOR;

export const listUiScrollToItemOnPreselectSelector = (state: RootStateSlice) =>
	state.app.list?.scrollToItemOnPreselect === true;

export const listUiOptionSelectionSelectionSelector = (state: RootStateSlice) =>
	state.app.list?.selectionBehaviorSelection || FEATURE_SELECTION_SELECT;
export const listUiOptionsShowVaryingInfoOnlySelector = (
	state: RootStateSlice,
) => state.app.list?.showVaryingListInfoOnly;

export const layerSwitcherShowInternalSelector = (state: RootStateSlice) =>
	state.app.layerSwitcher?.show?.internal;
export const layerSwitcherShowExternalSelector = (state: RootStateSlice) =>
	state.app.layerSwitcher?.show?.external;
export const layerSwitcherConfigInternalSelector = (state: RootStateSlice) =>
	state.app.layerSwitcher?.internal as LayerSwitcherConfigState | undefined;
export const layerSwitcherConfigExternalSelector = (state: RootStateSlice) =>
	state.app.layerSwitcher?.external as LayerSwitcherConfigState | undefined;

export const pageTitleShowSelector = (state: RootStateSlice) =>
	state.app.pageTitle?.show ?? false;

export const tagSwitcherShowSelector = (state: RootStateSlice) =>
	state.app.tagSwitcher?.show ?? false;
export const tagSwitcherToggleableGroups = (state: RootStateSlice) =>
	state.app.tagSwitcher?.toggleableGroups;
export const tagSwitcherSortTags = (state: RootStateSlice) =>
	state.app.tagSwitcher?.sortTags;
export const tagSwitcherDisplaySelector = (state: RootStateSlice) =>
	state.app.tagSwitcher?.display;
export const tagSwitcherTagIconsSelector = (state: RootStateSlice) =>
	state.app.tagSwitcher?.tagIcons;
export const tagSwitcherFeatureSourceIdSelector = (state: RootStateSlice) =>
	state.app.tagSwitcher?.featureSourceId;
export const tagSwitcherFeatureSourcesControllerNameSelector = (
	state: RootStateSlice,
) => state.app.tagSwitcher?.featureSourcesControllerName;

let tagSwitcherTagsCachedKey: string | undefined;
let tagSwitcherTagsCachedSelector: ReturnType<
	typeof createTagsWithCountFromFeatureSourceSelector
>;

export const tagSwitcherTagsSelector = (state: RootStateSlice) => {
	const controllerName =
		tagSwitcherFeatureSourcesControllerNameSelector(state);
	const featureSourceId = tagSwitcherFeatureSourceIdSelector(state);
	if (!controllerName || !featureSourceId) {
		return {};
	}

	const key = `${controllerName}:${featureSourceId}`;
	if (key !== tagSwitcherTagsCachedKey) {
		tagSwitcherTagsCachedKey = key;
		tagSwitcherTagsCachedSelector =
			createTagsWithCountFromFeatureSourceSelector(
				controllerName,
				featureSourceId,
			);
	}

	return tagSwitcherTagsCachedSelector(state);
};

export const viewToggleShowSelector = (state: RootStateSlice) =>
	state.app.viewToggle?.show;
export const viewToggleOptionsSelector = (state: RootStateSlice) =>
	state.app.viewToggle;

export const searchStatusSelector: Selector<RootStateSlice, SEARCH_STATUS> =
	createSelector(
		searchResultSelector,
		searchQuerySelector,
		createSelector(
			getSearchResultStatus,
			getSearchResultFeatures,
			(_: UiState["searchResult"], query: string | undefined) => !!query,
			(status, features, hasQuery): SEARCH_STATUS => {
				switch (status) {
					case FETCH_JSON_STATUS_ERROR:
						return SEARCH_STATUS_ERROR;
					case FETCH_JSON_STATUS_LOADING:
						return SEARCH_STATUS_LOADING;
					case FETCH_JSON_STATUS_SUCCESS:
						return hasQuery
							? features.length
								? SEARCH_STATUS_FOUND
								: SEARCH_STATUS_EMPTY
							: SEARCH_STATUS_INACTIVE;
					default:
						return hasQuery
							? SEARCH_STATUS_LOADING
							: SEARCH_STATUS_INACTIVE;
				}
			},
		),
	);
export const userPreferenceListVisibleSelector = (state: RootStateSlice) =>
	state.app.userPreferenceListVisible;

const EMPTY_SEARCH_RESULT_SELECTION_FEATURES: MapsightUiFeature[] = [];

const GEOJSON_COORDINATE_GEOMETRY_TYPES = new Set([
	"Point",
	"MultiPoint",
	"LineString",
	"MultiLineString",
	"Polygon",
	"MultiPolygon",
]);

function isValidGeometry(value: unknown): value is object {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const geometry = value as Record<string, unknown>;
	if (
		typeof geometry.type === "string" &&
		GEOJSON_COORDINATE_GEOMETRY_TYPES.has(geometry.type)
	) {
		return Array.isArray(geometry.coordinates);
	}
	if (geometry.type === "GeometryCollection") {
		return Array.isArray(geometry.geometries);
	}
	return false;
}

function isMapsightUiFeature(value: unknown): value is MapsightUiFeature {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const feature = value as Record<string, unknown>;
	if (feature.type !== "Feature") {
		return false;
	}
	if (typeof feature.id !== "string" && typeof feature.id !== "number") {
		return false;
	}
	if (!isValidGeometry(feature.geometry)) {
		return false;
	}
	if (typeof feature.properties !== "object" || feature.properties === null) {
		return false;
	}
	const props = feature.properties as Record<string, unknown>;
	return typeof props.id === "string" || typeof props.id === "number";
}

export const searchResultSelectionFeaturesSelector: Selector<
	RootStateSlice,
	MapsightUiFeature[]
> = createSelector(
	(state: RootStateSlice) => state.app.searchResultSelectionFeatures,
	(features) => {
		if (!features?.length) {
			return EMPTY_SEARCH_RESULT_SELECTION_FEATURES;
		}

		if (features.every(isMapsightUiFeature)) {
			return features;
		}

		const valid = features.filter(isMapsightUiFeature);
		return valid.length ? valid : EMPTY_SEARCH_RESULT_SELECTION_FEATURES;
	},
);
export const searchResultSelectionFeatureSourceSelector: Selector<
	RootStateSlice,
	FeatureSourceState
> = createSelector(
	searchResultSelectionFeaturesSelector,
	mapFeaturesToFeatureSource<MapsightUiFeature>,
);

export const featureDetailsSelector = (state: RootStateSlice) =>
	(state.app as FetchStateSlots)[DETAILS_CONTENT_STATE_KEY] as FetchTextState;
export const featureDetailsUrlSelector = (state: RootStateSlice) =>
	(
		(state.app as FetchStateSlots)[DETAILS_CONTENT_STATE_KEY] as
			FetchTextState | undefined
	)?.url;

export const featureDetailsHasErrorSelector: Selector<RootStateSlice, boolean> =
	createSelector(featureDetailsSelector, (detailsContent) =>
		detailsContent
			? detailsContent.status === FETCH_TEXT_STATUS_ERROR
			: false,
	);

export const featureDetailsHtmlSelector: Selector<
	RootStateSlice,
	string | null
> = createSelector(featureDetailsSelector, (detailsContent) =>
	detailsContent?.status === FETCH_TEXT_STATUS_SUCCESS
		? detailsContent.data
		: null,
);

export const createTagVisibleSelector =
	(featureSourceId: string, tagGroup: string, tag: string) =>
	(state: RootStateSlice) =>
		!!state[TAG_FILTER]?.visibleTags?.[featureSourceId]?.[tagGroup]?.[tag];

export const createTagGroupVisibleSelector =
	(featureSourceId: string, tagGroup: string) => (state: RootStateSlice) =>
		!!state[TAG_FILTER]?.visibleTagGroups?.[featureSourceId]?.[tagGroup];

export const isOverlayModalVisibleSelector = (state: RootStateSlice) =>
	state.app.isOverlayModalVisible === true;

export const selectedRegionIdSelector = (state: RootStateSlice) =>
	state.app.selectedRegion || null;

export const selectedRegionSelector: Selector<
	RootStateSlice,
	RegionState | null
> = createSelector(selectedRegionIdSelector, regionsSelector, (id, regions) =>
	id !== null && regions !== undefined ? (regions[id] as RegionState) : null,
);

export const miniLegendLayerIdSelector: Selector<
	RootStateSlice,
	string | null
> = createSelector(
	(state: RootStateSlice) =>
		visibleLayersWithMiniLegendsSelector(state[MAP] as MapState),
	(state: RootStateSlice) => state.app.miniLegendLayer,
	(visibleLayers, layerId) => {
		// no layers visible => return early
		if (!visibleLayers) {
			return null;
		}

		const visibleLayerIds = Object.keys(visibleLayers);

		// layer is defined and visible?
		if (layerId && visibleLayerIds.includes(layerId)) {
			return layerId;
		}

		// otherwise, default to first visible layer
		return visibleLayerIds[0] || null;
	},
);

export const selectedFeatureSelector: Selector<
	State,
	MapsightUiFeature | null
> = createSelector(
	(state: State) =>
		(state[FEATURE_SELECTIONS] as FeatureSelectionsState)[
			FEATURE_SELECTION_SELECT
		],
	(state: State) => state[FEATURE_SOURCES] as FeatureSourcesState,
	function getFeature(featureSelection, featureSources) {
		const features = getFilteredFeatures(featureSelection);
		const featureId = features && features[0];
		return featureId
			? (findFeatureInFeatureSourcesById(
					featureSources,
					featureId,
				) as MapsightUiFeature | null)
			: null;
	},
);

type MainPanelState = {
	feature: MapsightUiFeature | null;
	contentType: MainPanelContentType | null;
	collapsed: boolean;
};

export const createMainPanelContentTypeSelector = (
	options: Pick<
		MainPanelContextOptions,
		"showSelectionInfo" | "showList" | "collapsible"
	>,
): Selector<State, MainPanelState> =>
	createSelector(
		selectedFeatureSelector,
		(state: State) =>
			(state.app as UiState | undefined)?.userPreferenceListVisible,
		function getMainPanelState(feature, userPreferenceListVisible) {
			const {showSelectionInfo, showList, collapsible} = options;

			let contentType: MainPanelContentType = null;
			if (showSelectionInfo && feature) {
				contentType = "selectionInfo";
			} else if (showList) {
				contentType = "list";
			}

			return {
				feature: feature,
				contentType: contentType,
				collapsed:
					contentType === null ||
					(contentType === "list" &&
						collapsible &&
						!userPreferenceListVisible),
			} as const;
		},
	);

export const createSelectionIndexSelector = (
	featureIds: Array<string>,
	targetSelection: FeatureSelectionId,
): Selector<State, number> =>
	createSelector(
		(state: State) =>
			(state[FEATURE_SELECTIONS] as FeatureSelectionsState)[
				targetSelection
			]?.features,
		(selection) =>
			featureIds?.length && selection?.length
				? featureIds.indexOf(selection[0]!)
				: -1,
	);

export const featureSelectionInfoUiOptionsSelector = (state: RootStateSlice) =>
	state.app.featureSelectionInfo || {};

export const selectSelectionSelector = createFeatureSelectionSelector(
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_SELECT,
);
export const preselectSelectionSelector = createFeatureSelectionSelector(
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_PRESELECT,
);
export const highlightSelectionSelector = createFeatureSelectionSelector(
	FEATURE_SELECTIONS,
	FEATURE_SELECTION_HIGHLIGHT,
);

export const createFeatureSourceSelector = (
	listControllerName = FEATURE_LIST,
	featureSourcesControllerName = FEATURE_SOURCES,
): Selector<
	RootStateSlice,
	{featureSourceId?: string; featureSource?: FeatureSourceState}
> => {
	const listFeatureSourceIdSelector = createSelector(
		(state: State) => state[listControllerName] as ListState,
		featureSourceIdSelector,
	);
	const listFeatureSourceSelector = createListFeatureSelector(
		listControllerName,
		featureSourcesControllerName,
	);

	const selectWithRegistry = createSelector(
		listFeatureSourceIdSelector,
		listFeatureSourceSelector,
		(_state: State, registry: FilterRegistry) => registry,
		(_state: State, _registry: FilterRegistry, registryVersion: number) =>
			registryVersion,
		(featureSourceId, featureSource) => ({
			featureSourceId,
			featureSource,
		}),
	);

	return (state: RootStateSlice) => {
		const registry = getActiveFilterRegistry();
		return selectWithRegistry(state, registry, registry.getVersion());
	};
};
