import type {Config as DevToolsConfig} from "@redux-devtools/extension";
import type {Reducer, StoreEnhancer} from "@reduxjs/toolkit";
import {
	applyMiddleware,
	combineReducers,
	compose,
	legacy_createStore as reduxCreateStore,
} from "@reduxjs/toolkit";
import forEach from "lodash/forEach";
import mapValues from "lodash/mapValues";
import {batchDispatchMiddleware} from "redux-batched-actions";

import createFilteredReducerForPath from "@mapsight/lib-redux/create-filtered-reducer-for-path";
import createPrefixedAsyncActionMiddleware from "@mapsight/lib-redux/create-prefixed-async-action-middleware";
import enableAsyncDispatch from "@mapsight/lib-redux/enable-async-dispatch";
import enableControlledDispatchAndObserve from "@mapsight/lib-redux/enable-controlled-dispatch-and-observe";

import {
	ASYNC_ACTION_FLAG,
	CONTROLLED_ACTION_FLAG,
	STATE_PATH_KEY,
} from "@/lib/base/actions";
import type {BaseController} from "@/lib/base/controller";
import type {FutureFlags} from "@/lib/base/future";
import {resolveUnsetAction} from "@/lib/base/future";
import {createRefreshScheduleMiddleware} from "@/lib/feature-sources/refresh-schedule";
import defaultPredicate from "@/redux-devtools/defaultPredicate";
import defaultSanitizeAction from "@/redux-devtools/defaultSanitizeAction";
import type {Action, EnhancedStore} from "@/types";

import {ensureNonNullable, isNonNullable} from "./internal/nonNullable";

type StoreOptions = {
	/**
	 * redux dev tools options
	 * @see https://github.com/zalmoxisus/redux-devtools-extension/blob/master/docs/API/Arguments.md
	 */
	reduxDevToolsOptions?: Partial<DevToolsConfig>;
	/**
	 * Passed as the third argument to Mapsight async thunks (e.g. `load()`).
	 * UI uses this for `featureSourceCache` / `featureSourceRevision`.
	 */
	extraArgument?: unknown;
	/**
	 * Opt in to the next major's behavior for this store. `true` is the next
	 * major's behavior now, omitted or `false` is today's behavior. Several
	 * stores on one page can use different settings. See Decision 012.
	 */
	future?: FutureFlags;
};

export type {FutureFlags};
export {
	createFilterRegistry,
	getActiveFilterRegistry,
	getDefaultFilterRegistry,
	getFilterRegistryScopeResolver,
	runWithFilterRegistry,
	setFilterRegistryScopeResolver,
	type FilterRegistry,
	type FilterRegistryInitial,
	type FilterRegistryOptions,
	type FilterRegistryScopeResolver,
} from "@/lib/filter/selectors";

/**
 * Creates an enhanced redux store, which contains all the state of a mapsight application.
 *
 * @param controllers map of controller instances
 * @param appReducers optional map of key => Reducer to add
 * @param preLoadedState optional plain object pre-loaded state to be merged
 * @param appEnhancer optional Enhancer to compose
 * @param options additional options for the store creation, see below:
 * @returns created, enhanced, store
 */
export function createMapsightStore<
	TStore extends EnhancedStore = EnhancedStore,
>(
	controllers: Record<string, BaseController>,
	appReducers: Record<string, Reducer> = {},
	preLoadedState = {},
	appEnhancer: StoreEnhancer | null = null,
	options: StoreOptions = {},
): TStore {
	const {reduxDevToolsOptions = {}, extraArgument, future = {}} = options;
	const unsetRemovesKey = future.v15_unsetRemovesKey === true;

	/**
	 * Previous root state, passed as the historic 3rd `globalState` argument to
	 * `controller.reduce(slice, action, globalState)`.
	 *
	 * @deprecated Prefer reading sibling state via selectors / controller
	 *   `init()` + `getStore()`. The 3rd reduce argument will be removed in the
	 *   next major of `@mapsight/core`.
	 */
	let previousRootState: Record<string, unknown> = preLoadedState;

	// Get reducers from controllers bound to the controller
	const coreReducers = mapValues(controllers, (controller, key) =>
		createFilteredReducerForPath(
			(state, action: Action) =>
				(
					controller.reduce as (
						state: unknown,
						action: unknown,
						/** @deprecated See createMapsightStore previousRootState. */
						globalState?: unknown,
					) => unknown
				)(
					state,
					// the path is relative to the controller state here
					unsetRemovesKey
						? resolveUnsetAction(state, action)
						: action,
					previousRootState,
				),
			key,
			STATE_PATH_KEY,
		),
	);

	const combinedReducer = combineReducers({
		...coreReducers,
		...appReducers,
	});

	const reducer: typeof combinedReducer = (state, action) => {
		if (state !== undefined) {
			previousRootState = state;
		}
		const next = combinedReducer(state, action);
		previousRootState = next;
		return next;
	};

	const coreEnhancer = ((createStore) => (baseReducer, preloadedState) => {
		const store = createStore(
			baseReducer,
			preloadedState,
		) as unknown as EnhancedStore;
		enableAsyncDispatch(store, ASYNC_ACTION_FLAG);
		enableControlledDispatchAndObserve(store, CONTROLLED_ACTION_FLAG);
		store.getController = (name) => ensureNonNullable(controllers[name]);

		return store;
	}) as StoreEnhancer;
	const coreMiddlewareEnhancer = applyMiddleware(
		createRefreshScheduleMiddleware(),
		createPrefixedAsyncActionMiddleware(
			ASYNC_ACTION_FLAG,
			undefined,
			extraArgument,
		),
		batchDispatchMiddleware,
	);

	// When `extraArgument` is set, core async middleware must wrap `appEnhancer`.
	// UI installs `redux-thunk` there; if thunk is outer, it intercepts flagged
	// `load()` functions and calls them without this `extraArgument`.
	// When it is omitted, keep the historical order so an app-provided thunk
	// still sees flagged Mapsight thunks first.
	const enhancers = (
		extraArgument === undefined
			? [coreEnhancer, appEnhancer, coreMiddlewareEnhancer]
			: [coreEnhancer, coreMiddlewareEnhancer, appEnhancer]
	).filter(isNonNullable);

	let enhancer: StoreEnhancer;

	// Enable redux dev tools
	if (
		typeof window !== "undefined" &&
		window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__
	) {
		const devCompose = window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__({
			trace: true,
			actionSanitizer: defaultSanitizeAction,
			predicate: defaultPredicate,
			...reduxDevToolsOptions,
		});
		enhancer = devCompose(...enhancers);
	} else {
		enhancer = compose(...enhancers);
	}

	const store = reduxCreateStore(reducer, preLoadedState, enhancer) as TStore;

	// bind controllers to store
	forEach(controllers, (controller) => controller.bindToStore(store));

	// after all are bound, init each
	forEach(controllers, (controller) => controller.init());

	return store;
}
