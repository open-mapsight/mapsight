import type {ComponentType, ElementType, HTMLAttributes} from "react";

import type {
	DeepPartial,
	DetailsUrlOptions,
	FullUiState,
	FutureFlags,
	MapsightConfig,
	MapsightCoreAction,
	MapsightCoreState,
	MapsightRuntimeScope,
	MapsightUiAppReducer,
	MapsightUiReHydrationState,
	MapsightUiStore,
	PluginPhase,
	SiteConfig,
	UiState,
} from "@mapsight/ui-headless";
import type {SourceStatusHandler} from "@mapsight/ui-headless/source-status";
import type {MapsightTrackingHandler} from "@mapsight/ui-headless/tracking";
import type {Store, StoreEnhancer} from "@reduxjs/toolkit";

import type {BaseController} from "@mapsight/core/lib/base/controller";
import type {
	CacheTtlPolicy,
	FeatureSourceCache,
} from "@mapsight/core/lib/feature-sources/cache";
import type {State} from "@mapsight/core/types";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import type {FeatureListItemDistanceLabelProps} from "./components/feature-list-item/types";
import type {HeadingOptions} from "./headings";
import type {MapsightUiComponents} from "./helpers/components";

export type {
	CreateMapsightRuntimeScopeOptions,
	DeepPartial,
	DetailsUrlOptions,
	FetchJsonState,
	FetchTextState,
	FullUiState,
	FutureFlags,
	HeadlessCreateOptions,
	HeadlessPluginContext,
	HeadlessPluginDefinition,
	HeadlessPluginFunction,
	HeadlessPluginInstance,
	LayerSwitcherConfigState,
	ListDefaultSortingConfig,
	ListDefaultSortingConfigByFeatureSource,
	MainPanelContentType,
	MainPanelContextOptions,
	MainPanelContextState,
	MainPanelContextValue,
	MainPanelPosition,
	MapsightCoreAction,
	MapsightCoreReducer,
	MapsightCoreState,
	MapsightRuntimeScope,
	MapsightRuntimeScopeResolver,
	MapsightSiteConfig,
	MapsightUiAppReducer,
	MapsightUiFeature,
	MapsightUiFeatureId,
	MapsightUiFeatureProperty,
	MapsightUiPlace,
	MapsightUiPlaceGroup,
	MapsightUiPlacesData,
	MapsightUiReHydrationState,
	MapsightUiStore,
	MapsightUiView,
	PluginPhase,
	RegionState,
	RegionsState,
	SelectFeatureActionOptions,
	SiteConfig,
	UiState,
} from "@mapsight/ui-headless";

/**
 * We keep a context object for each mapsight ui instance holding all the information
 * plugins will be passed this object and may manipulate it's properties
 */
export type MapsightUiContext = {
	/** indicates if the instance has committed at least once (available after init) */
	hasRendered: boolean;
	/** the container element the instance should be rendered into (available after init) */
	container: HTMLElement | null;
	/** the mapsight core vector style function (see @mapsight/core) (available after init) */
	styleFunction: MapsightStyleFunction;
	/** base mapsight config (available after init) TODO: document further */
	baseMapsightConfig: Partial<MapsightConfig>;
	/** options on how to create the mapsight app (available after init) */
	createOptions: CreateOptions;
	/** array of app channel listener definitions (available after init) */
	appChannelListeners: AppChannelListenerDefinition[];
	/** initial state (available after init) TODO: document further */
	initialState?: DeepPartial<{app: UiState}>;
	/** indicates if the instance has been re-hydrated (available after init) */
	isStateReHydrated?: boolean;
	/**
	 * Set by a plugin in `afterInit` when the page address fixes the initial map
	 * view. Plugins that would otherwise recentre the map at startup leave the
	 * view alone then.
	 */
	initialViewFromAddress?: boolean;
	/**
	 * What plugins such as the local storage plugin have restored for a hydrated
	 * page (available after init). Each one merges its own entry into the state
	 * after the first render. Plugins that set a part of it earlier take that part
	 * out.
	 */
	restoredStates?: Record<string, unknown>[];
	/**
	 * The filters in the initial state before such a plugin restored others, if
	 * it did so before the first render (available after init).
	 */
	filtersBeforeRestore?: Record<string, unknown>;
	/** map of controllers (available after init) */
	controllers?: Record<string, BaseController>;
	/** redux store enhancer (available after create) */
	storeEnhancer?: StoreEnhancer;
	/** redux store (available after create) */
	store?: MapsightUiStore;
	/** Stable initial snapshot for React hydration, captured before afterCreate plugins. */
	serverState?: State;
	/**
	 * Function to render the app (available after create). Render without waiting for plugins
	 * (for e.g. waiting on external data).
	 */
	render?: MapsightUiRenderFunction<any>;
	/**
	 * Function to render the app async (available after create). Render allowing plugins to
	 * delay render (for e.g. waiting on external data).
	 */
	renderAsync?: MapsightUiAsyncRenderFunction<any>;
	/** indicates whether the render is delayed by a promise returned by the plugin function
	 * (available before render) */
	canPluginsDelayRender?: boolean;
	/**
	 * Aborts when `renderAsync()` stops waiting for plugins, also if one of them
	 * failed or another `renderAsync()` starts. Plugins end the work then that
	 * they started only for this render. The next render gets a new signal.
	 */
	renderSignal?: AbortSignal;
	/** props to be rendered (available after render) */
	rendererProps?: ExternalMapsightUiRendererProps;
	/** the reference that may have been returned by the renderer (available after render)*/
	renderRef?: any;
};

/**
 * plugin function that gets called
 */
export type PluginFunction = (
	context: MapsightUiContext,
) => // TODO: return `Promise<unknown> | unknown`?
Promise<unknown> | void;

/**
 * plugin instance
 */
export type PluginInstance = {
	/** optional plugin to be called after initialization */
	afterInit?: PluginFunction;
	/** optional plugin to be called after creation */
	afterCreate?: PluginFunction;
	/** optional plugin to be called before scheduling rendering */
	beforeRender?: PluginFunction;
	/** Called after commit (or renderer return for legacy synchronous renderers). */
	afterRender?: PluginFunction;
};

export type PluginDefinition = [string, null | PluginInstance];

export type InternalMapsightUiRendererProps = {
	store: Store<State>;
	/** Pass to React-Redux Provider for the lifetime of a hydrated tree. */
	serverState?: State;
	/** Call during the renderer invocation, then signal commit with the returned callback. */
	deferCommit?: () => () => void;
	components: MapsightUiComponents;
	appChannelListeners: AppChannelListenerDefinition[];
	future?: FutureFlags;
	/** Host pictogram ids, combined with ids derived from layers and loaded list/search features. */
	citationPictogramIds?: readonly string[];
	headings?: HeadingOptions;
	runtimeScope?: MapsightRuntimeScope;
	/** False if the instance was created with `tracking: false`. */
	isMatomoEnabled?: boolean;
};

export type ExternalMapsightUiRendererProps = {
	requestUrlSearch?: string;
	title?: string;
};

export type MapsightUiRendererProps = ExternalMapsightUiRendererProps &
	InternalMapsightUiRendererProps;

/**
 * @param container the container element the instance should be rendered into
 * @param props props to render
 * @param hydrate whether to hydrate existing render target, default: false
 * @returns may return a value depending on the renderer
 */
export type MapsightUiRenderer<R = undefined> = (
	container: null | HTMLElement,
	props: MapsightUiRendererProps,
	hydrate: boolean | undefined,
) => R;

/**
 * @param rendererProps props to render
 * @returns may return a value depending on the renderer
 */
export type MapsightUiRenderFunction<R> = (
	rendererProps: ExternalMapsightUiRendererProps,
) => R;

/**
 * @param rendererProps props to render
 * @returns may return a value depending on the renderer
 */
export type MapsightUiAsyncRenderFunction<R> = (
	rendererProps: ExternalMapsightUiRendererProps,
) => Promise<R>;

export type AppChannelListenerDefinition = [string, EventListener];

type BivariantCoreReducer = {
	bivarianceHack(
		state: MapsightCoreState | undefined,
		action: MapsightCoreAction,
	): MapsightCoreState;
}["bivarianceHack"];

export type CreateOptions = {
	/** Validate Mapsight config ingress in development (default: true in dev). */
	validateConfig?: boolean;

	/**
	 * Opt into next-major behavior. See Decision 012.
	 */
	future?: FutureFlags;
	/** Host pictogram ids, combined with ids derived from layers and loaded list/search features. */
	citationPictogramIds?: readonly string[];
	/** Page-outline placement and exceptions. Read when future.v8_automaticHeadings is true. */
	headings?: HeadingOptions;

	// store
	storeEnhancer?: StoreEnhancer;
	reducers?: {
		[x: string]: undefined | BivariantCoreReducer;
		app?: MapsightUiAppReducer;
	};
	uiState?: UiState;

	// functionality
	plugins?: PluginDefinition[];
	controllers?: Record<string, BaseController>;
	/**
	 * When `true` or an options object, `browserEmbed` prepends
	 * `createDefaultPlugins`. Prefer an explicit `plugins` list for new hosts.
	 */
	useDefaultPlugins?: boolean | Record<string, unknown>;
	/** @deprecated Prefer `useDefaultPlugins` */
	defaultPluginsOptions?: Record<string, unknown>;
	/**
	 * Historic sugar: invoked as an `afterCreate` plugin with the UI context.
	 * Prefer a named plugin in `plugins` for new hosts.
	 */
	hook?: (context: MapsightUiContext) => void;

	// rendering
	components?: MapsightUiComponents;
	renderer?: MapsightUiRenderer<any>;
	dehydratedStateAttributeName?: string;
	reHydratedState?: MapsightUiReHydrationState;
	renderBreakpoints?: Record<string, [number, number]>;
	partialChangeHandler?: EventListener;

	appChannelListeners?: AppChannelListenerDefinition[];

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
	 * Receives tracking events such as searches (see `MapsightTrackingEvent`).
	 * Defaults to sending them to Matomo (`window._paq`). Pass your own handler
	 * to use another tool, or `false` to track nothing. Feature selections,
	 * fullscreen and the time filter are not part of `MapsightTrackingEvent`
	 * yet. They always go to Matomo, unless this is `false`.
	 */
	tracking?: MapsightTrackingHandler | false;
	/** Optional load failure and recovery notifications, independent of search analytics. */
	onSourceStatus?: SourceStatusHandler;
	/**
	 * Optional per-request / per-instance runtime scope isolating i18n,
	 * `siteConfig`, and `@mapsight/core` filter functions for concurrent SSR.
	 */
	runtimeScope?: MapsightRuntimeScope;
} & Partial<SiteConfig> &
	DetailsUrlOptions;

export type FeatureListProps<T extends ElementType = "div"> = {
	additionalClasses?: string | null;
	as?: T;
	attributes?: HTMLAttributes<HTMLElement> & Record<string, unknown>;
	headerAs?: ElementType;
	contentAs?: ElementType;
	footerAs?: ElementType;
	itemAs?: ElementType;
	itemDistanceLabelAs?: ComponentType<FeatureListItemDistanceLabelProps> | null;
	enableKeyboardControl?: boolean;
	autoloadFeatureSource?: boolean;
	sort?: boolean;
	filter?: boolean;
	enableScrollPosition?: boolean;
	overrideListUiOptions?: Partial<FullUiState["list"]>;
	listControllerName?: string;
};

// Re-export PluginPhase reference to keep unused import lint clean
export type {PluginPhase as MapsightUiPluginPhase};
