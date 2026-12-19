import {legacy_createStore as createStore} from "@reduxjs/toolkit";
import {describe, expect, it} from "vitest";

import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";

import {DETAILS_CONTENT_STATE_KEY} from "../../config/constants/app";
import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import {
	FETCH_TEXT_REQUEST,
	FETCH_TEXT_STATUS_LOADING,
	FETCH_TEXT_STATUS_SUCCESS,
	FETCH_TEXT_SUCCESS,
} from "../../store/actions";
import type {MapsightUiContext} from "../../types";
import createFeatureDetailsLoadedPlugin from "./render-await-feature-details-loaded";

type TestState = Record<string, unknown>;

function makeContext(initialState: TestState) {
	const plugin = createFeatureDetailsLoadedPlugin();
	const context = {
		canPluginsDelayRender: true,
		baseMapsightConfig: initialState,
	} as unknown as MapsightUiContext;
	void plugin.afterInit?.(context);

	const state = initialState;
	const store = createStore(
		(s: TestState = state, action: Record<string, unknown>) => {
			if (action.type === LOAD_FEATURE_SOURCE_ERROR) {
				const sources = (s[FEATURE_SOURCES] ?? {}) as Record<
					string,
					Record<string, unknown>
				>;
				const id = action.id as string;
				return {
					...s,
					[FEATURE_SOURCES]: {
						...sources,
						[id]: {...sources[id], isLoading: false},
					},
				};
			}
			if (action.type === FETCH_TEXT_REQUEST) {
				const app = (s.app ?? {}) as Record<string, unknown>;
				return {
					...s,
					app: {
						...app,
						[action.key as string]: {
							url: action.url,
							status: FETCH_TEXT_STATUS_LOADING,
						},
					},
				};
			}
			if (action.type === FETCH_TEXT_SUCCESS) {
				const app = (s.app ?? {}) as Record<string, unknown>;
				const key = action.key as string;
				return {
					...s,
					app: {
						...app,
						[key]: {
							...(app[key] as Record<string, unknown>),
							status: FETCH_TEXT_STATUS_SUCCESS,
							data: action.data,
						},
					},
				};
			}
			return s;
		},
		initialState,
		context.storeEnhancer as never,
	);
	context.store = store as never;
	return {plugin, context, store};
}

describe("render-await-feature-details-loaded", () => {
	it("resolves immediately when the selected feature does not exist and no sources are loading", async () => {
		const {plugin, context} = makeContext({
			[FEATURE_SELECTIONS]: {select: {features: ["missing-id"]}},
			[FEATURE_SOURCES]: {
				pois: {
					isLoading: false,
					data: {type: "FeatureCollection", features: []},
				},
			},
			app: {},
		});

		await expect(plugin.beforeRender?.(context)).resolves.toBeUndefined();
	});

	it("resolves once the last loading feature source errors without finding the feature", async () => {
		const {plugin, context, store} = makeContext({
			[FEATURE_SELECTIONS]: {select: {features: ["missing-id"]}},
			[FEATURE_SOURCES]: {
				pois: {isLoading: true},
			},
			app: {},
		});

		let done = false;
		const promise = Promise.resolve(plugin.beforeRender?.(context)).then(
			() => {
				done = true;
			},
		);
		await Promise.resolve();
		expect(done).toBe(false);

		store.dispatch({type: LOAD_FEATURE_SOURCE_ERROR, id: "pois"});
		await promise;
		expect(done).toBe(true);
	});

	it("ignores FETCH_TEXT_SUCCESS for unrelated keys and clears watchers after settling", async () => {
		const feature = {
			id: "f1",
			type: "Feature",
			geometry: {type: "Point", coordinates: [10, 52]},
			properties: {
				id: "f1",
				detailsUrl: "https://example.org/f1",
			},
		};
		const {plugin, context, store} = makeContext({
			[FEATURE_SELECTIONS]: {select: {features: ["f1"]}},
			[FEATURE_SOURCES]: {
				pois: {
					isLoading: false,
					ids: ["f1"],
					featuresById: {f1: feature},
					data: {
						type: "FeatureCollection",
						features: [feature],
					},
				},
			},
			app: {
				[DETAILS_CONTENT_STATE_KEY]: {
					url: "https://example.org/f1",
					status: FETCH_TEXT_STATUS_LOADING,
				},
			},
		});

		let done = false;
		const promise = Promise.resolve(plugin.beforeRender?.(context)).then(
			() => {
				done = true;
			},
		);
		await Promise.resolve();
		expect(done).toBe(false);

		store.dispatch({
			type: FETCH_TEXT_SUCCESS,
			key: "otherKey",
			data: "irrelevant",
		});
		await Promise.resolve();
		expect(done).toBe(false);

		store.dispatch({
			type: FETCH_TEXT_SUCCESS,
			key: DETAILS_CONTENT_STATE_KEY,
			data: "<p>Loaded</p>",
		});
		await promise;
		expect(done).toBe(true);

		// Subsequent source-load actions should not re-trigger cleared watchers
		expect(() =>
			store.dispatch({type: LOAD_FEATURE_SOURCE_SUCCESS, id: "pois"}),
		).not.toThrow();
	});
});
