import type {Reducer, StoreEnhancer} from "@reduxjs/toolkit";
import {applyMiddleware, compose} from "@reduxjs/toolkit";
import merge from "lodash/merge";
import {thunk} from "redux-thunk";

import {createMapsightStore} from "@mapsight/core";
import type {BaseController} from "@mapsight/core/lib/base/controller";
import {layerIdsExternalSwitcherSelector} from "@mapsight/core/lib/map/state-selectors";

import {siteConfig} from "./config";
import {VIEW_MOBILE} from "./config/constants/app";
import * as c from "./config/constants/controllers";
import type {MapsightConfig} from "./config/schema";
import {validateMapsightConfig} from "./config/schema/validate";
import {createHeadlessControllers} from "./controllers/headless";
import uiReducers from "./store/reducers";
import type {
	HeadlessCreateOptions,
	HeadlessPluginContext,
	MapsightUiStore,
	PluginPhase,
	UiState,
} from "./types";

export const defaultHeadlessUiState: UiState = {
	isFullscreen: false,
	listQuery: "",
	listSorting: undefined,
	listDefaultSortingByFeatureSource: {},
	listPage: 0,
	searchQuery: "",
	searchResult: {},
	searchResultSelectionFeatures: [],
	title: "",
	userPreferenceListVisible: true,
	mapIsOutOfViewport: false,
	view: VIEW_MOBILE,
	viewBreakpoints: [],
	embeddedMap: false,
	searchInMap: true,
	pageTitle: {show: true},
	tagSwitcher: {
		show: false,
		featureSourceId: undefined,
		featureSourcesControllerName: c.FEATURE_SOURCES,
		toggleableGroups: false,
		sortTags: false,
	},
	viewToggle: {
		show: true,
		deselectFeaturesOnToggle: true,
	},
	layerSwitcher: {
		show: {internal: true, external: false},
		internal: {
			layerIdsSelector: undefined,
			grouped: false,
			splitBaseLayers: false,
			collapsibleGroups: false,
		},
		external: {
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
			desktop: "scrollToMap",
			mobile: "expandInList",
		},
		detailsInList: false,
		showSelectedOnly: false,
		highlightOnMouse: true,
		selectOnClick: true,
		deselectOnClick: false,
		cyclingControl: false,
		sortControl: true,
		layerSwitcherControl: false,
		tagSwitcherControl: false,
		filterControl: true,
		paginationControl: false,
		itemsPerPage: 10,
		stickyHeader: true,
		showVaryingListInfoOnly: true,
	},
	featureSelectionInfo: {
		stickyHeader: false,
		stuckHeaderHeight: 30,
	},
	regions: {},
	places: {},
};

export type HeadlessMapsightInstance = {
	store: MapsightUiStore;
	controllers: Record<string, BaseController>;
	context: HeadlessPluginContext;
};

function runPluginsSync(
	plugins: HeadlessCreateOptions["plugins"],
	phase: PluginPhase,
	context: HeadlessPluginContext,
) {
	if (!plugins) {
		return;
	}
	for (const [, plugin] of plugins) {
		void plugin?.[phase]?.(context);
	}
}

/**
 * Create a platform-agnostic Mapsight Redux store (suitable for React Native,
 * Node, or custom web renderers) using headless controllers and the standard
 * Mapsight UI state slice, reducers, and common plugins.
 */
export function createHeadlessMapsightStore(
	baseMapsightConfig: Partial<MapsightConfig> | Record<string, unknown> = {},
	createOptions: HeadlessCreateOptions = {},
): HeadlessMapsightInstance {
	if (createOptions.baseUrl !== undefined) {
		siteConfig.baseUrl = createOptions.baseUrl;
	}
	if (createOptions.imagesUrl !== undefined) {
		siteConfig.imagesUrl = createOptions.imagesUrl;
	}
	if (createOptions.searchUrl !== undefined) {
		siteConfig.searchUrl = createOptions.searchUrl;
	}
	if (createOptions.searchQueryParameter !== undefined) {
		siteConfig.searchQueryParameter = createOptions.searchQueryParameter;
	}

	const validatedConfig =
		createOptions.validateConfig === true
			? validateMapsightConfig(baseMapsightConfig, {
					context: "createHeadlessMapsightStore",
				})
			: baseMapsightConfig;

	const initialState = merge({}, validatedConfig, {
		app: merge({}, defaultHeadlessUiState, createOptions.uiState),
	});

	const context: HeadlessPluginContext = {
		baseMapsightConfig: validatedConfig,
		createOptions,
		initialState,
	};

	const controllers = {
		...createHeadlessControllers(),
		...createOptions.controllers,
	};
	context.controllers = controllers;

	const thunkEnhancer = applyMiddleware(thunk) as unknown as StoreEnhancer;
	const storeEnhancer: StoreEnhancer = createOptions.storeEnhancer
		? (compose(thunkEnhancer, createOptions.storeEnhancer) as StoreEnhancer)
		: thunkEnhancer;
	context.storeEnhancer = storeEnhancer;

	runPluginsSync(createOptions.plugins, "afterInit", context);

	const mergedReducers: Record<string, Reducer> = {};
	for (const [name, reducer] of Object.entries({
		...uiReducers,
		...createOptions.reducers,
	})) {
		if (reducer) {
			mergedReducers[name] = reducer as Reducer;
		}
	}

	const extraArgument =
		createOptions.featureSourceCache !== undefined ||
		createOptions.featureSourceRevision !== undefined ||
		createOptions.featureSourceCacheTtl !== undefined
			? {
					featureSourceCache: createOptions.featureSourceCache,
					featureSourceRevision: createOptions.featureSourceRevision,
					featureSourceCacheTtl: createOptions.featureSourceCacheTtl,
				}
			: undefined;

	const store = createMapsightStore<MapsightUiStore>(
		controllers,
		mergedReducers,
		context.initialState,
		storeEnhancer,
		{
			extraArgument,
			future: createOptions.future?.v8_unsetRemovesKey
				? {v15_unsetRemovesKey: true}
				: undefined,
		},
	);
	context.store = store;

	runPluginsSync(createOptions.plugins, "afterCreate", context);
	runPluginsSync(createOptions.plugins, "beforeRender", context);

	return {store, controllers, context};
}
