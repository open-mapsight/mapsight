import type {AnyAction, StoreEnhancer, ThunkAction} from "@reduxjs/toolkit";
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
import type {MapsightRuntimeScope} from "./runtime/ssr-context";
import type {SourceStatusHandler} from "./source-status";
import type {FETCH_JSON_STATUS, FETCH_TEXT_STATUS} from "./store/actions";
import type {RootStateSlice} from "./store/selectors";
import type {MapsightTrackingHandler} from "./tracking";

// helper type https://stackoverflow.com/a/61132308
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

/**
 * `fetchText` / `fetchJson` keep their request state in the `app` slice under
 * the key the caller passes, next to the typed `UiState` fields.
 */
export type FetchStateSlots = Record<
	string,
	FetchTextState | FetchJsonState | undefined
>;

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
	selectedRegion: string | null;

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
		/**
		 * Move the focus to the details of a place, or to its entry in the list,
		 * when it gets selected. Default true. Set false if your own controls
		 * select places and keep the focus. `trapFocus` has no effect then.
		 */
		autoFocus?: boolean;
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
		/**
		 * Say above the list that a filter is active (search text, tags or
		 * dates), with a button that resets it. Default false.
		 */
		showActiveFilter?: boolean;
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
		 * Never requests the position. Default false. An explicit
		 * `itemDistanceLabelAs` prop on `FeatureList` takes precedence.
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
		/**
		 * `"list"` (default) shows one row per tag. `"chips"` shows chips with
		 * the number of features each tag still leads to, most frequent first.
		 */
		display?: "list" | "chips";
		/** Icon id per tag, shown on its chip. */
		tagIcons?: Record<string, string | undefined>;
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
	miniLegendLayer: string | null;
};

export type UiState = DeepPartial<FullUiState>;

export type SiteConfig = {
	baseUrl: string;
	imagesUrl: string;
	searchUrl: string;
	searchQueryParameter: string;
	/**
	 * Height in px that your page covers at the top of the window in a view, for
	 * example with a sticky header. The list header sticks below it. Not used in
	 * `fullscreen`, where the app covers your page. Default 0.
	 */
	topOffsetForView: (view: string) => number;
	lang?: string;
};

/** Limits which addresses a server render loads. They do not affect browsers. */
export type DetailsUrlOptions = {
	/**
	 * Origins besides that of `baseUrl` from which the server may load the
	 * document behind a feature's `detailsUrl`, for example
	 * `["https://data.example.org"]`. Scheme, host and port have to match exactly.
	 * The browser loads the details of other origins after hydration.
	 */
	detailsUrlOrigins?: string[];
	/**
	 * Let the server load details from any origin, including internal ones. Only
	 * safe if you control the data of all feature sources.
	 */
	dangerouslyAllowAnyDetailsUrlOrigin?: boolean;
};

export type MapsightUiReHydrationState = {
	app: UiState;
	[x: string | number | symbol]: unknown; // TODO: add type defs in @mapsight/core for state
};

// TODO: Move these to @mapsight/core types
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
> = {
	bivarianceHack(state: T | undefined, action: U): T;
}["bivarianceHack"];

export type MapsightUiAppReducer = MapsightCoreReducer<UiState>;

/**
 * Opt-in switches for the next major of `@mapsight/ui`.
 * `true` is next-major behavior now; omitted/`false` is today’s default.
 * Keys are added only when a leftover behavior must stay dual-path in this major.
 * Flags are removed when that major ships. See Decision 012.
 */
export type FutureFlags = {
	/** Stack filters before the list in the mobile view. Default false in 7.x. */
	v8_stackedFilters?: boolean;
	/**
	 * Use the ARIA `Tooltip` for leftover hint.css call sites (RegionSelector).
	 * Default `false` (hint.css). This will be the only behavior in v8.
	 */
	v8_ariaControlTooltip?: boolean;
	/**
	 * Expand list text search from a labeled button. Default `false` keeps the
	 * visible label + input (7.x host CSS). This will be the only behavior in v8.
	 */
	v8_listSearchButton?: boolean;
	/**
	 * Render `metaData.attribution` as plain text instead of HTML. Default `false`
	 * keeps HTML. Use `metaData.dangerouslySetAttributionHtml` for markup, which
	 * is always rendered as HTML. This will be the only behavior in v8.
	 */
	v8_attributionText?: boolean;
	/** Derive native heading ranks from headings.baseLevel (default 2). Default false in 7.x. */
	v8_automaticHeadings?: boolean;
	/**
	 * `unset(path)` deletes the key of its parent object from the Redux state
	 * instead of leaving it there with an `undefined` value (core future flag
	 * `v15_unsetRemovesKey`). Array elements and plain `set(path, undefined)`
	 * are unchanged. Default `false`. This will be the only behavior in v8.
	 */
	v8_unsetRemovesKey?: boolean;
	/** Use native date inputs and include the full last day of the range. Default false in 7.x. */
	v8_nativeTimeFilter?: boolean;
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
	/**
	 * @deprecated Raw HTML for the entire list row (`dangerouslySetInnerHTML` +
	 *   wrapper `role="button"`). Prefer typed `itemAs` / default list content.
	 *   Removed in the next major of `@mapsight/ui`.
	 */
	| "overrideListHtml"
	/**
	 * @deprecated Optional rename of the `overrideListHtml` feature property.
	 *   Removed in the next major of `@mapsight/ui`.
	 */
	| "__overrideListHtmlProp"
	| "isIncompleteSuggest";

export type MapsightUiFeatureId = string | number;

export type MapsightUiFeatureTagGroup = {
	andJunction?: boolean | undefined;
	tags: string[];
};

export type MapsightUiFeatureProperties = {
	id: MapsightUiFeatureId;
	title?: string | undefined;
	description?: string | undefined;
	listInformation?: string | undefined;
	detailsUrl?: string | undefined;
	group?: string | undefined;
	mapsightIconId?: string | undefined;
	listName?: string | undefined;
	name?: string | undefined;
	tooltip?: string | undefined;
	tagGroups?:
		Record<string, MapsightUiFeatureTagGroup | undefined> | undefined;
	permanentLink?: string | undefined;
	overrideListHtml?: string | undefined;
	__overrideListHtmlProp?: string | undefined;
	isIncompleteSuggest?: boolean | undefined;
	[key: string]: unknown;
};

export type MapsightUiFeature = Feature & {
	id: MapsightUiFeatureId;
	// TODO: Why are we using `object` here instead of the default `Geometry` type?
	geometry: object;
	properties: MapsightUiFeatureProperties;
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
	/** Validate Mapsight config ingress in development (default: true in dev). */
	validateConfig?: boolean;
	/** Opt into next-major behavior. See Decision 012. */
	future?: FutureFlags;
	storeEnhancer?: StoreEnhancer;
	reducers?: {
		[x: string]: undefined | MapsightCoreReducer;
		app?: MapsightUiAppReducer;
	};
	uiState?: UiState;
	plugins?: HeadlessPluginDefinition[];
	controllers?: Record<string, BaseController>;
	/**
	 * Optional xhr-json document cache (process memory on SSR, later IDB in the browser).
	 * Injected into `load()` via the store extra argument. Opt-in: missing = today’s fetch path.
	 */
	featureSourceCache?: FeatureSourceCache;
	/** Revision token included in document cache keys (`url` + revision). */
	featureSourceRevision?: string;
	/** Clamp document-cache freshness (min / default / max). */
	featureSourceCacheTtl?: Partial<CacheTtlPolicy>;
	/**
	 * Receives tracking events such as searches. Without a handler nothing is
	 * tracked. See `MapsightTrackingEvent`.
	 */
	tracking?: MapsightTrackingHandler;
	/** Optional load failure and recovery notifications, independent of search analytics. */
	onSourceStatus?: SourceStatusHandler;
	/**
	 * Optional per-request / per-instance runtime scope isolating i18n,
	 * `siteConfig`, and `@mapsight/core` filter functions for concurrent SSR.
	 */
	runtimeScope?: MapsightRuntimeScope;
} & Partial<SiteConfig> &
	DetailsUrlOptions;

/** Alias kept compatible with web plugins that only read headless context fields. */
export type PluginInstance = HeadlessPluginInstance<HeadlessPluginContext>;
export type PluginFunction = HeadlessPluginFunction<HeadlessPluginContext>;
export type PluginDefinition = HeadlessPluginDefinition<HeadlessPluginContext>;
