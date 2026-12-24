import type {Reducer, StoreEnhancer} from "@reduxjs/toolkit";
import {applyMiddleware, compose} from "@reduxjs/toolkit";
import merge from "lodash/merge";
import {thunk, withExtraArgument} from "redux-thunk";

import {createMapsightStore} from "@mapsight/core";
import type {BaseController} from "@mapsight/core/lib/base/controller";
import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";

import {siteConfig} from "./config";
import type {MapsightConfig} from "./config/schema";
import {validateMapsightConfig} from "./config/schema/validate";
import {createHeadlessControllers} from "./controllers/headless";
import {runWithMapsightRuntime} from "./runtime/ssr-context";
import {createSourceStatusMiddleware} from "./source-status";
import {defaultHeadlessUiState} from "./store/default-ui-state";
import uiReducers from "./store/reducers";
import {createServerThunkArgument} from "./store/server-details";
import {createTrackingMiddleware} from "./tracking";
import type {
	HeadlessCreateOptions,
	HeadlessPluginContext,
	HeadlessPluginDefinition,
	MapsightUiStore,
	PluginPhase,
} from "./types";

export {defaultHeadlessUiState};

export type HeadlessMapsightInstance = {
	store: MapsightUiStore;
	controllers: Record<string, BaseController>;
	context: HeadlessPluginContext;
};

/** A later plugin with the same name replaces the earlier one in its position (as in `create()`). */
function flattenPlugins(
	plugins: HeadlessPluginDefinition[],
): HeadlessPluginDefinition[] {
	const positionByName: Record<string, number> = {};
	const flattened: HeadlessPluginDefinition[] = [];
	for (const plugin of plugins) {
		const [name] = plugin;
		const position = positionByName[name];
		if (position !== undefined) {
			flattened.splice(position, 1, plugin);
		} else {
			positionByName[name] = flattened.length;
			flattened.push(plugin);
		}
	}
	return flattened.filter(([, plugin]) => !!plugin);
}

/** Call each plugin's `phase` hook without awaiting it; log failures instead of throwing. */
function callAndForgetPlugins(
	plugins: HeadlessPluginDefinition[],
	phase: PluginPhase,
	context: HeadlessPluginContext,
) {
	for (const [name, plugin] of plugins) {
		try {
			const result = plugin?.[phase]?.(context);
			void Promise.resolve(result).catch((error: unknown) => {
				console.error(
					`Mapsight plugin "${name}" failed in ${phase}:`,
					error,
				);
			});
		} catch (error) {
			console.error(
				`Mapsight plugin "${name}" threw in ${phase}:`,
				error,
			);
		}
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
	const build = (): HeadlessMapsightInstance => {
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
			siteConfig.searchQueryParameter =
				createOptions.searchQueryParameter;
		}

		const validatedConfig =
			(createOptions.validateConfig ?? isDevelopment())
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

		const {tracking, onSourceStatus} = createOptions;
		const thunkEnhancer = applyMiddleware(
			typeof window === "undefined"
				? withExtraArgument(createServerThunkArgument(createOptions))
				: thunk,
			...(tracking ? [createTrackingMiddleware(tracking)] : []),
			...(onSourceStatus
				? [createSourceStatusMiddleware(onSourceStatus)]
				: []),
		) as unknown as StoreEnhancer;
		const storeEnhancer: StoreEnhancer = createOptions.storeEnhancer
			? (compose(
					thunkEnhancer,
					createOptions.storeEnhancer,
				) as StoreEnhancer)
			: thunkEnhancer;
		context.storeEnhancer = storeEnhancer;

		const plugins = flattenPlugins(createOptions.plugins ?? []);
		callAndForgetPlugins(plugins, "afterInit", context);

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
						featureSourceRevision:
							createOptions.featureSourceRevision,
						featureSourceCacheTtl:
							createOptions.featureSourceCacheTtl,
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

		callAndForgetPlugins(plugins, "afterCreate", context);
		callAndForgetPlugins(plugins, "beforeRender", context);

		return {store, controllers, context};
	};

	return createOptions.runtimeScope
		? runWithMapsightRuntime(createOptions.runtimeScope, build)
		: build();
}
