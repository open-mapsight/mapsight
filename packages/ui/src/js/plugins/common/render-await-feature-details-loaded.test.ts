import {legacy_createStore as createStore} from "@reduxjs/toolkit";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";

import {DETAILS_CONTENT_STATE_KEY} from "../../config/constants/app";
import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import nodeEmbed from "../../embed/node";
import {
	FETCH_TEXT_REQUEST,
	FETCH_TEXT_STATUS_LOADING,
	FETCH_TEXT_STATUS_SUCCESS,
	FETCH_TEXT_SUCCESS,
} from "../../store/actions";
import type {MapsightUiContext} from "../../types";
import createFeatureDetailsLoadedPlugin from "./render-await-feature-details-loaded";
import createAwaitListPlugin from "./render-await-list-feature-sources-loaded";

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

describe("deep-linked feature details during SSR", () => {
	const detailsUrl = "https://example.org/poi.html";
	const sourceUrl = "https://example.org/pois.geojson";

	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	function stubFetch() {
		const fetch = vi.fn((url: string) =>
			Promise.resolve({
				ok: true,
				status: 200,
				headers: {get: () => null},
				json: () =>
					Promise.resolve({
						type: "FeatureCollection",
						features: [
							{
								id: "poi",
								type: "Feature",
								properties: {name: "Museum", detailsUrl},
								geometry: {
									type: "Point",
									coordinates: [10, 52],
								},
							},
						],
					}),
				text: () =>
					Promise.resolve(
						String(url) === detailsUrl ? "<p>Open daily</p>" : "",
					),
			}),
		);
		vi.stubGlobal("fetch", fetch);
		return fetch;
	}

	function embedFor(selectedId: string, order: "listFirst" | "detailsFirst") {
		const list = ["awaitList", createAwaitListPlugin()] as const;
		const details = [
			"awaitDetails",
			createFeatureDetailsLoadedPlugin(),
		] as const;
		return nodeEmbed({
			styleFunction: vi.fn(() => undefined),
			baseMapsightConfig: {
				map: {layers: {}},
				list: {featureSource: "pois"},
				featureSources: {pois: {type: "xhr-json", url: sourceUrl}},
				featureSelections: {select: {features: [selectedId]}},
			},
			createOptions: {
				validateConfig: false,
				uiState: {map: {show: false}, list: {show: false}},
				renderer: () => "<p>ready</p>",
				plugins:
					order === "listFirst"
						? [[...list], [...details]]
						: [[...details], [...list]],
			},
		});
	}

	async function render(embed: ReturnType<typeof embedFor>) {
		let detailsAtRender: unknown;
		let rendered = false;
		void embed.renderAsync().then(() => {
			rendered = true;
			const state = embed.store?.getState() as
				{app?: Record<string, unknown>} | undefined;
			detailsAtRender = state?.app?.[DETAILS_CONTENT_STATE_KEY];
		});
		await vi.advanceTimersByTimeAsync(100);
		expect(rendered).toBe(true);
		return detailsAtRender;
	}

	it.each(["listFirst", "detailsFirst"] as const)(
		"waits for the details although the source load is still queued (%s)",
		async (order) => {
			stubFetch();
			const details = await render(embedFor("poi", order));
			expect(details).toMatchObject({
				url: detailsUrl,
				status: FETCH_TEXT_STATUS_SUCCESS,
				data: "<p>Open daily</p>",
			});
		},
	);

	it("does not hang when the loaded source lacks the selected feature", async () => {
		const fetch = stubFetch();
		await render(embedFor("missing-id", "listFirst"));
		expect(fetch).toHaveBeenCalledOnce();
	});
});
