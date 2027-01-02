import {
	type MapsightRuntimeScope,
	getActiveMapsightRuntimeScope,
	runWithMapsightRuntime,
} from "@mapsight/ui-headless/runtime/ssr-context";
import {createSourceStatusMiddleware} from "@mapsight/ui-headless/source-status";
import {defaultHeadlessUiState} from "@mapsight/ui-headless/store/default-ui-state";
import {createServerThunkArgument} from "@mapsight/ui-headless/store/server-details";
import {createTrackingMiddleware} from "@mapsight/ui-headless/tracking";
import {type Reducer, applyMiddleware, compose} from "@reduxjs/toolkit";
import merge from "lodash/merge";
import {thunk, withExtraArgument} from "redux-thunk";

import {createMapsightStore} from "@mapsight/core";
import {async} from "@mapsight/core/lib/base/actions";
import {load, suspendRefresh} from "@mapsight/core/lib/feature-sources/actions";
import {isDevelopment} from "@mapsight/core/lib/helpers";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {siteConfig} from "./config";
import * as c from "./config/constants/controllers";
import type {MapsightConfig} from "./config/schema";
import {validateMapsightConfig} from "./config/schema/validate";
import {createDefaultControllers} from "./controllers/defaults";
import {
	sanitizeRehydratedState,
	withLoadingFeatureSources,
} from "./embed/sanitize-rehydrated-state";
import {
	applySnapshotDeletions,
	applySnapshotFeatureArrays,
} from "./embed/snapshot-deletions";
import {matomoTracking} from "./helpers/matomo-tracking";
import {
	assertNonNullable,
	isNonNullable,
	mapNonNullable,
} from "./helpers/non-nullable";
import {mergeCreateOptions} from "./merge-create-options";
import uiReducers from "./store/reducers";
import type {
	CreateOptions,
	MapsightUiContext,
	MapsightUiRenderer,
	MapsightUiRendererProps,
	MapsightUiStore,
	PluginDefinition,
	PluginPhase,
} from "./types";

export {
	DEFAULT_LANGUAGE,
	MapsightRuntimeContext,
	MapsightRuntimeProvider,
	createBaseDictionary,
	createDefaultSiteConfig,
	createMapsightRuntimeScope,
	getActiveMapsightRuntimeScope,
	getDefaultSiteConfig,
	getMapsightRuntimeScopeResolver,
	getSiteConfig,
	runWithMapsightRuntime,
	setMapsightRuntimeScopeResolver,
	setSiteConfig,
	useDocumentLanguage,
	useMapsightRuntime,
	useMapsightRuntimeScope,
	useSiteConfig,
	useTranslate,
	type CreateMapsightRuntimeScopeOptions,
	type MapsightRuntimeProviderProps,
	type MapsightRuntimeScope,
	type MapsightRuntimeScopeResolver,
	type MapsightSiteConfig,
} from "./runtime";

/**
 * Default mapsight ui renderer (Does nothing but log a warning!).
 */
const defaultRenderer: MapsightUiRenderer<void> = (
	_container,
	_props,
	_hydrate = false,
) => {
	console.info("create has to be passed a renderer to render the app");
};

// FIXME: What's the point in having this if it's all undefined?
const defaultCreateOptions: CreateOptions = {
	baseUrl: undefined,
	imagesUrl: undefined,
	// search
	searchUrl: undefined,
	searchQueryParameter: undefined,
	reHydratedState: undefined,
	uiState: defaultHeadlessUiState,

	plugins: [],
	renderer: defaultRenderer,
	components: {},
	renderBreakpoints: {
		// NOTE: Keep in sync with css!
		mobile: [0, 767],
		tablet: [768, 1014],
		desktop: [1015, -1],
	},
	partialChangeHandler: undefined,

	// add additional reducers
	reducers: {...uiReducers},
};

/**
 * Creates a mapsight ui instance.
 *
 * When `createOptions.runtimeScope` is provided, synchronous setup, plugin
 * hooks, and renders run inside that scope and pass it into `AppContext` via
 * `MapsightRuntimeProvider`. For concurrent SSR hosts whose async plugins
 * (e.g. async `beforeRender` hooks) call imperative APIs (`registerTranslations`,
 * `translate`, `siteConfig`, `addFilterFunction`) after an `await`, also
 * install an `AsyncLocalStorage`-backed resolver via
 * {@link setMapsightRuntimeScopeResolver} and wrap each request in `als.run`.
 *
 * @param container element the mapsight ui app should be rendered into
 * @param styleFunction the mapsight core vector style function (see @mapsight/core)
 * @param [baseMapsightConfig] base mapsight configuration TODO: document further
 * @param [createOptions] ui creation options TODO: document further
 * @param [isServer] pass `true` if a server simulates `window`. Without a `window`,
 *     the limits for server renders (`createOptions.detailsUrlOrigins`, no refreshing
 *     of feature sources) always apply.
 * @returns mapsight ui instance
 */
export function create(
	container: HTMLElement | null,
	styleFunction: MapsightStyleFunction,
	baseMapsightConfig: Partial<MapsightConfig> = {},
	createOptions: CreateOptions = {},
	isServer = false,
): MapsightUiContext {
	const mergedCreateOptions = mergeCreateOptions(
		defaultCreateOptions,
		createOptions,
	);
	const shouldValidate =
		mergedCreateOptions.validateConfig ?? isDevelopment();
	const validatedBaseMapsightConfig = shouldValidate
		? validateMapsightConfig(baseMapsightConfig, {
				context: "create()",
			})
		: baseMapsightConfig;

	const context: MapsightUiContext = {
		hasRendered: false,
		container: container,
		styleFunction: styleFunction,
		baseMapsightConfig: validatedBaseMapsightConfig,
		createOptions: mergedCreateOptions,
		// A new array, because plugins add their own listeners.
		appChannelListeners: [...(createOptions.appChannelListeners ?? [])],
	};

	const explicitRuntimeScope = context.createOptions.runtimeScope;
	const withRuntime = <T>(
		scope: MapsightRuntimeScope | undefined,
		fn: () => T,
	): T => (scope ? runWithMapsightRuntime(scope, fn) : fn());
	const withExplicitRuntime = <T>(fn: () => T): T =>
		withRuntime(explicitRuntimeScope, fn);

	return withExplicitRuntime(() => {
		// transfer some create options to active site config (scoped if inside a runtime scope, otherwise module default)
		siteConfig.baseUrl =
			context.createOptions.baseUrl ?? siteConfig.baseUrl;
		siteConfig.imagesUrl =
			context.createOptions.imagesUrl || siteConfig.imagesUrl;
		siteConfig.searchUrl =
			context.createOptions.searchUrl || siteConfig.searchUrl;
		siteConfig.searchQueryParameter =
			context.createOptions.searchQueryParameter ||
			siteConfig.searchQueryParameter;
		siteConfig.topOffsetForView =
			context.createOptions.topOffsetForView ??
			siteConfig.topOffsetForView;

		// initial state
		context.initialState = merge({}, context.baseMapsightConfig, {
			app: context.createOptions.uiState,
		});
		delete context.createOptions.uiState;

		// override initial state by re-hydration
		context.isStateReHydrated = false;
		let loadingFeatureSourceIds: string[] = [];
		let resumeFeatureSourceIds: string[] = [];
		if (context.createOptions.reHydratedState !== undefined) {
			context.isStateReHydrated = true;
			const sanitized = sanitizeRehydratedState(
				context.createOptions.reHydratedState,
			);
			merge(context.initialState, sanitized.state);
			if (sanitized.deletedPaths !== undefined) {
				applySnapshotFeatureArrays(
					context.initialState,
					sanitized.state,
				);
				applySnapshotDeletions(
					context.initialState,
					sanitized.deletedPaths,
				);
			}
			({loadingFeatureSourceIds, resumeFeatureSourceIds} = sanitized);
		}

		// setup controllers
		context.controllers = Object.assign(
			createDefaultControllers(context),
			context.createOptions.controllers,
		);

		// The work for a render can start before it, for example in `afterCreate`.
		let renderWork = new AbortController();
		let isRenderWaiting = false;
		context.renderSignal = renderWork.signal;
		const renewRenderWork = () => {
			if (renderWork.signal.aborted) {
				renderWork = new AbortController();
				context.renderSignal = renderWork.signal;
			}
		};

		// store enhancer
		const tracking = context.createOptions.tracking ?? matomoTracking;
		const {onSourceStatus} = context.createOptions;
		const uiStoreEnhancer = applyMiddleware(
			isServer || typeof window === "undefined"
				? withExtraArgument(
						createServerThunkArgument(
							context.createOptions,
							() => context.renderSignal,
						),
					)
				: thunk,
			...(tracking ? [createTrackingMiddleware(tracking)] : []),
			...(onSourceStatus
				? [createSourceStatusMiddleware(onSourceStatus)]
				: []),
		);
		// @ts-expect-error TODO
		context.storeEnhancer = context.createOptions.storeEnhancer
			? compose(uiStoreEnhancer, context.createOptions.storeEnhancer)
			: uiStoreEnhancer;

		// plugin: afterInit
		callAndForgetPlugins(context, "afterInit");

		context.store = createMapsightStore<MapsightUiStore>(
			context.controllers,
			Object.fromEntries(
				Object.entries(context.createOptions.reducers ?? {})
					.map(([name, reducer]) =>
						mapNonNullable(
							reducer,
							(reducer) => [name, reducer] as const,
						),
					)
					.filter(isNonNullable),
			) as Record<string, Reducer>,
			context.initialState,
			context.storeEnhancer,
			{
				...(context.createOptions.featureSourceCache
					? {
							extraArgument: {
								featureSourceCache:
									context.createOptions.featureSourceCache,
								featureSourceRevision:
									context.createOptions.featureSourceRevision,
								featureSourceCacheTtl:
									context.createOptions.featureSourceCacheTtl,
							},
						}
					: {}),
				future: {
					v15_unsetRemovesKey:
						context.createOptions.future?.v8_unsetRemovesKey ===
						true,
				},
			},
		);

		if (isServer) {
			// A page is rendered once. With a simulated `window`, the refresh timers
			// would go on after that and keep this instance in memory.
			context.store.dispatch(suspendRefresh());
		}

		// Redux updates replace this snapshot; never recapture it from a live store
		// after browser plugins, resumed fetches, or host code have run.
		context.serverState = context.isStateReHydrated
			? withLoadingFeatureSources(
					context.store.getState(),
					loadingFeatureSourceIds,
				)
			: undefined;

		let hasScheduledRender = false;
		let renderVersion = 0;

		// render
		function internalRender(
			overrideRuntimeScope?: MapsightRuntimeScope,
		): unknown {
			const activeRuntimeScope =
				overrideRuntimeScope ??
				explicitRuntimeScope ??
				getActiveMapsightRuntimeScope();
			return withRuntime(activeRuntimeScope, () => {
				const hydrate =
					!hasScheduledRender && context.isStateReHydrated;
				assertNonNullable(context.store);
				assertNonNullable(context.createOptions.renderer);

				const version = ++renderVersion;
				let deferred = false;
				let committed = false;
				let returned = false;
				const finishCommit = () => {
					if (committed || version !== renderVersion) return;
					committed = true;
					context.hasRendered = true;
					withRuntime(activeRuntimeScope, () =>
						callAndForgetPlugins(context, "afterRender"),
					);
				};
				let signaled = false;
				const onCommit = () => {
					signaled = true;
					// Synchronous renderers can commit before returning their renderRef.
					if (returned) finishCommit();
				};
				const props: MapsightUiRendererProps = {
					store: context.store,
					components: context.createOptions.components || {},
					appChannelListeners: context.appChannelListeners,
					future: context.createOptions.future,
					headings: context.createOptions.headings,
					isMatomoEnabled: context.createOptions.tracking !== false,
					...(activeRuntimeScope
						? {runtimeScope: activeRuntimeScope}
						: {}),
					...context.rendererProps,
					serverState: context.serverState,
					deferCommit: () => {
						deferred = true;
						return onCommit;
					},
				};
				context.renderRef = context.createOptions.renderer(
					context.container,
					props,
					hydrate,
				);
				hasScheduledRender = true;
				returned = true;
				if (!deferred || signaled) finishCommit();

				return context.renderRef;
			});
		}

		// Render without waiting for plugins (for e.g. waiting on external data)
		context.render = function mapsightUiRender(rendererProps) {
			const renderRuntimeScope =
				explicitRuntimeScope ?? getActiveMapsightRuntimeScope();
			return withRuntime(renderRuntimeScope, () => {
				context.rendererProps = rendererProps;
				context.canPluginsDelayRender = false;
				renewRenderWork();

				callAndForgetPlugins(context, "beforeRender");

				return internalRender(renderRuntimeScope);
			});
		};

		// Render allowing plugins to delay render (for e.g. waiting on external data)
		context.renderAsync = async function mapsightUiRenderAsync(
			rendererProps,
		) {
			const renderRuntimeScope =
				explicitRuntimeScope ?? getActiveMapsightRuntimeScope();
			context.rendererProps = rendererProps;
			context.canPluginsDelayRender = true;
			if (isRenderWaiting) {
				// Plugins can only wait for one render. The earlier one goes on with
				// the data that is there.
				renderWork.abort();
			}
			renewRenderWork();
			isRenderWaiting = true;
			const work = renderWork;

			try {
				await withRuntime(renderRuntimeScope, () =>
					callAndAwaitPlugins(context, "beforeRender"),
				);
			} finally {
				if (work === renderWork) {
					isRenderWaiting = false;
				}
				work.abort();
			}

			return internalRender(renderRuntimeScope);
		};

		// plugin: afterCreate
		callAndForgetPlugins(context, "afterCreate");

		// SSR may dehydrate isLoading with no data (await timed out). Load those
		// sources on the client after plugins have had a chance to start their own.
		if (resumeFeatureSourceIds.length > 0 && context.store) {
			for (const featureSourceId of resumeFeatureSourceIds) {
				context.store.dispatch(
					async(load(c.FEATURE_SOURCES, featureSourceId)),
				);
			}
		}

		return context;
	});
}

/**
 * Overrides plugins with the same name (last to come wins), null unsets the plugin,
 * Flattened order is in order of first occurrence of a name.
 *
 * @param plugins (sorted) array of plugin definitions to be flattened, null unsets
 * @returns flattened plugin definitions
 */
function flattenPlugins(plugins: Array<PluginDefinition>) {
	const pluginPositionByName: Record<string, number> = {};
	const flattenedPlugins: Array<PluginDefinition> = [];

	plugins.forEach(function filterPlugin(plugin) {
		const [key] = plugin;
		const position = pluginPositionByName[key];
		if (position !== undefined) {
			flattenedPlugins.splice(position, 1, plugin);
		} else {
			pluginPositionByName[key] = flattenedPlugins.length;
			flattenedPlugins.push(plugin);
		}
	});

	return flattenedPlugins.filter(([_, plugin]) => !!plugin);
}

/**
 * @param context context in which the plugin will be called
 * @param phase phase of the plugin
 * @returns array of plugin call return values
 */
function callPlugins(
	context: MapsightUiContext,
	phase: PluginPhase,
): Array<Promise<unknown>> {
	return flattenPlugins(context.createOptions?.plugins ?? [])
		.map(([name, plugin]) => {
			try {
				return plugin?.[phase]?.(context) ?? undefined;
			} catch (error) {
				console.error(
					`Mapsight plugin "${name}" threw in ${phase}:`,
					error,
				);
				return Promise.reject(error);
			}
		})
		.filter(isNonNullable);
}

/**
@param context context in which the plugin will be called
@param phase phase of the plugin
 */
function callAndForgetPlugins(context: MapsightUiContext, phase: PluginPhase) {
	Promise.allSettled(callPlugins(context, phase)).catch(() => {});
}

/**
 * @param context context in which the plugin will be called
 * @param phase phase of the plugin
 * @returns promise that all plugins are resolved
 */
async function callAndAwaitPlugins(
	context: MapsightUiContext,
	phase: PluginPhase,
): Promise<void> {
	await Promise.all(callPlugins(context, phase));
}
