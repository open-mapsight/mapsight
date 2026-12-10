import type {
	AnyAction,
	Reducer,
	StoreEnhancer,
	ThunkAction,
} from "@reduxjs/toolkit";
import type {BatchAction} from "redux-batched-actions";

import type {BaseController} from "@mapsight/core/lib/base/controller";
import type {
	CacheTtlPolicy,
	FeatureSourceCache,
} from "@mapsight/core/lib/feature-sources/cache";
import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";
import type {EnhancedStore, Feature} from "@mapsight/core/types";

import type {View} from "./config/constants/app";
import type {TAG_FILTER, TIME_FILTER} from "./config/constants/controllers";
import type {MapsightConfig} from "./config/schema";
import type {FETCH_JSON_STATUS, FETCH_TEXT_STATUS} from "./store/actions";
import type {RootStateSlice} from "./store/selectors";

export type DeepPartial<T> = T extends object
	? {
			[P in keyof T]?: DeepPartial<T[P]>;
		}
	: T;

export type MapsightUiPlace = {title: string; x: number; y: number; z?: number};
export type MapsightUiPlaceGroup = {
	type: "group";
	title: string;
	entries: MapsightUiPlacesData;
};
export type MapsightUiPlacesData = Record<
	string,
	MapsightUiPlace | MapsightUiPlaceGroup
>;

export type MapsightUiStore = EnhancedStore<RootStateSlice>;

export type MapsightUiView = View;

export type LayerSwitcherConfigState = {
	setFeatureSourceId: string[] | true | undefined;
	grouped: boolean;
	layerIdsSelector: (state: object) => string[];
	splitBaseLayers?: boolean;
	/**
	 * When true, overlay groups can collapse and show visible/total counts.
	 * Only applies when `splitBaseLayers` is also enabled.
	 */
	collapsibleGroups?: boolean;
};

export type FetchTextState = {
	url: string | null;
	status: FETCH_TEXT_STATUS;
	data: string | null;
	error: string | null;
	lastUpdate: number | null;
};

export type FetchJsonState<TData = unknown> = {
	url: string | null;
	status: FETCH_JSON_STATUS;
	data: TData | null;
	error: string | null;
	lastUpdate: number | null;
};

export type RegionState = {
	label: string;
	bounds: [number, number, number, number];
};

export type RegionsState = Record<string, RegionState>;

export type ListDefaultSortingConfig = {
	place: string;
	preferGeolocation?: boolean;
};

export type ListDefaultSortingConfigByFeatureSource = Record<
	string,
	ListDefaultSortingConfig
>;

export type FullUiState = {
	isFullscreen: boolean;

	regions: RegionsState;
	selectedRegion: string;

	places: MapsightUiPlacesData;

	embeddedMap: boolean;

	title: string;

	metaTags: Array<{
		name: string | undefined;
		property: string | undefined;
		content: string;
	}>;

	searchInMap: boolean;
	/** Set false for SSR-safe search embedding inside a host form. Defaults to true. */
	searchRenderForm?: boolean;
	/**
	 * Opt in to skip links ("Skip to the map / list / search") at the start of
	 * the instance, shown on keyboard focus. Default false; planned default in v8.
	 */
	skipLinks?: boolean;
	searchQuery: string;
	searchResult: FeatureSourceState & {
		status: "error" | "loading" | "success" | null;
	};
	searchResultSelectionFeatures: MapsightUiFeature[];

	view: MapsightUiView;
	viewDefaultDesktop: "desktop" | "fullscreen";
	viewDefaultMobile: "mobile" | "mapOnly";
	viewBreakpoints: MapsightUiView[];
	mapIsOutOfViewport: boolean;

	isOverlayModalVisible: boolean;

	userPreferenceListVisible: boolean;
	listSorting: string;
	listDefaultSortingByFeatureSource?: ListDefaultSortingConfigByFeatureSource;
	listQuery: string;
	/** Bumps on every list-query write so empty resets still reach the field. */
	listQueryEpoch?: number;
	listPage: number;
	lastListScrollPosition: number;

	featureSelectionInfo: {
		/** Opt in to trapping Tab focus in the non-modal details region. Default false. */
		trapFocus?: boolean;
		stuckHeaderHeight: number;
		stickyHeader: boolean;
		/**
		 * Details presentation in the map-only view: `"panel"` (default) docks
		 * a fixed-height panel below the map, `"bottomSheet"` shows a
		 * resizable bottom sheet.
		 */
		mapOnlyPresentation?: "panel" | "bottomSheet";
		/**
		 * Bottom sheet heights as fractions (0–1] of the viewport height,
		 * smallest first. The sheet opens at the smallest. Default `[0.5, 0.8]`.
		 */
		bottomSheetSnaps?: number[];
	};
	pageTitle: {
		show: boolean;
	};
	list: {
		show: boolean;
		selectOnClick: true | false | "mainAndIcon";
		showVaryingListInfoOnly: boolean;
		cyclingControl: boolean;
		deselectOnClick: boolean;
		filterControl: boolean;
		paginationControl: boolean;
		selectionBehavior: {
			desktop: "scrollToMap" | null;
			mobile: "expandInList" | "scrollToMap" | "showInMapOnlyView" | null;
		};
		selectionBehaviorSelection: "select" | "preselect";
		scrollToItemOnPreselect: boolean;
		showSelectedOnly: boolean;
		itemsPerPage: number;
		stickyHeader: boolean;
		highlightOnMouse: boolean;
		/**
		 * Show each item's distance to the user's geolocation once it is known.
		 * Never requests the position. Default false.
		 */
		distanceLabel?: boolean;
		sortControl: boolean;
		layerSwitcherControl: boolean;
		tagSwitcherControl: boolean;
		detailsInList: boolean;
		integratedList: boolean;
		renderAs: string;
		/** Falsy disables grouping; "auto" uses contextual headings (h3 without the flag). */
		renderGroupAs: string;
	};
	viewToggle: {
		show: boolean;
		deselectFeaturesOnToggle: boolean;
	};
	layerSwitcher: {
		show: {
			internal: boolean;
			external: boolean;
		};
		internal: LayerSwitcherConfigState;
		external: LayerSwitcherConfigState;
	};
	tagSwitcher: {
		show: boolean;
		featureSourceId: string;
		featureSourcesControllerName: string;
		sortTags: boolean;
		toggleableGroups: boolean;
	};
	map: {
		show: boolean;
	};
	[TIME_FILTER]: {
		show: boolean;
	};
	[TAG_FILTER]: {
		show: boolean;
		featureSourceId: string;
	};
	miniLegendLayer: string;
};

export type UiState = DeepPartial<FullUiState>;

export type SiteConfig = {
	baseUrl: string;
	imagesUrl: string;
	searchUrl: string;
	searchQueryParameter: string;
	topOffsetForView: (view: string) => number;
	lang?: string;
};

export type MapsightUiReHydrationState = {
	app: UiState;
	[x: string | number | symbol]: unknown;
};

export type MapsightCoreAction = AnyAction &
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	ThunkAction<any, any, any, any> &
	BatchAction;

/**
 * @deprecated Use `State` from `@mapsight/core/types` or `MapsightConfig` from
 * `@mapsight/ui-headless/config/schema` for config ingress. Kept for legacy app reducer typing.
 */
export type MapsightCoreState =
	string | number | Array<MapsightCoreState | null | undefined> | object;
/** @deprecated Prefer `Reducer<T, MapsightCoreAction>` with a concrete slice type. */
export type MapsightCoreReducer<
	T extends MapsightCoreState = MapsightCoreState,
	U extends MapsightCoreAction = MapsightCoreAction,
> = Reducer<T, U>;

export type MapsightUiAppReducer = MapsightCoreReducer<UiState>;

export type FutureFlags = {
	v8_ariaControlTooltip?: boolean;
	v8_listSearchButton?: boolean;
	v8_attributionText?: boolean;
	v8_automaticHeadings?: boolean;
	v8_unsetRemovesKey?: boolean;
};

export type MapsightUiFeatureProperty =
	| "title"
	| "description"
	| "listInformation"
	| "detailsUrl"
	| "group"
	| "mapsightIconId"
	| "listName"
	| "name"
	| "tooltip"
	| "tagGroups"
	| "permanentLink"
	| "overrideListHtml"
	| "__overrideListHtmlProp"
	| "isIncompleteSuggest";

export type MapsightUiFeatureId = string | number;

export type MapsightUiFeature = Feature & {
	id: MapsightUiFeatureId;
	geometry: object;
	properties: Record<MapsightUiFeatureProperty, any> & {
		id: MapsightUiFeatureId;
	};
	bbox?: [number, number, number, number];
};

export type MainPanelPosition = "left" | "below";
export type MainPanelContentType = "selectionInfo" | "list" | null;

export type MainPanelContextOptions = {
	showSelectionInfo: boolean;
	showList: boolean;
	collapsible: boolean;
	panelPosition: MainPanelPosition;
};

export type MainPanelContextState = {
	feature: MapsightUiFeature | null;
	contentType: MainPanelContentType;
	collapsed: boolean;
};

export type MainPanelContextValue = MainPanelContextOptions &
	MainPanelContextState;

export type SelectFeatureActionOptions = {
	keyboard?: boolean;
};

/**
 * Minimal plugin context shared by headless and web Mapsight instances.
 * Web plugins in `@mapsight/ui` narrow this to `MapsightUiContext`.
 */
export type HeadlessPluginContext = {
	baseMapsightConfig: Partial<MapsightConfig>;
	createOptions: Partial<SiteConfig> & {
		validateConfig?: boolean;
		future?: FutureFlags;
	};
	initialState?: DeepPartial<{app: UiState}>;
	controllers?: Record<string, BaseController>;
	storeEnhancer?: StoreEnhancer;
	store?: MapsightUiStore;
};

export type HeadlessPluginFunction<
	TContext extends HeadlessPluginContext = HeadlessPluginContext,
> = (context: TContext) => Promise<unknown> | void;

export type PluginPhase =
	"afterInit" | "afterCreate" | "beforeRender" | "afterRender";

export type HeadlessPluginInstance<
	TContext extends HeadlessPluginContext = HeadlessPluginContext,
> = {
	afterInit?: HeadlessPluginFunction<TContext>;
	afterCreate?: HeadlessPluginFunction<TContext>;
	beforeRender?: HeadlessPluginFunction<TContext>;
	afterRender?: HeadlessPluginFunction<TContext>;
};

export type HeadlessPluginDefinition<
	TContext extends HeadlessPluginContext = HeadlessPluginContext,
> = [string, null | HeadlessPluginInstance<TContext>];

export type HeadlessCreateOptions = {
	validateConfig?: boolean;
	future?: FutureFlags;
	storeEnhancer?: StoreEnhancer;
	reducers?: {
		[x: string]: undefined | MapsightCoreReducer;
		app?: MapsightUiAppReducer;
	};
	uiState?: UiState;
	plugins?: HeadlessPluginDefinition[];
	controllers?: Record<string, BaseController>;
	featureSourceCache?: FeatureSourceCache;
	featureSourceRevision?: string;
	featureSourceCacheTtl?: Partial<CacheTtlPolicy>;
} & Partial<SiteConfig>;

/** Alias kept compatible with web plugins that only read headless context fields. */
export type PluginInstance = HeadlessPluginInstance<HeadlessPluginContext>;
export type PluginFunction = HeadlessPluginFunction<HeadlessPluginContext>;
export type PluginDefinition = HeadlessPluginDefinition<HeadlessPluginContext>;
