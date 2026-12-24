import {legacy_createStore as createStore} from "@reduxjs/toolkit";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
	deselectAll,
	selectExclusively,
} from "@mapsight/core/lib/feature-selections/actions";
import {
	LOAD_FEATURE_SOURCE_ERROR,
	LOAD_FEATURE_SOURCE_SUCCESS,
} from "@mapsight/core/lib/feature-sources/actions";
import {createMemoryFeatureSourceCache} from "@mapsight/core/lib/feature-sources/cache/memory-cache";

import {DETAILS_CONTENT_STATE_KEY} from "../../config/constants/app";
import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
} from "../../config/constants/controllers";
import browserEmbed from "../../embed/browser";
import nodeEmbed from "../../embed/node";
import {create} from "../../index";
import {
	FETCH_TEXT_REQUEST,
	FETCH_TEXT_STATUS_LOADING,
	FETCH_TEXT_STATUS_SUCCESS,
	FETCH_TEXT_SUCCESS,
	setFeatureDetailsUrl,
} from "../../store/actions";
import type {
	CreateOptions,
	FetchTextState,
	MapsightUiContext,
} from "../../types";
import createDefaultServerPlugins from "../server-defaults";
import createFeatureDetailsUrlPlugin from "./feature-selection-details-url";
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
		vi.restoreAllMocks();
	});

	function stubFetch(isPending = (_url: string) => false) {
		const fetch = vi.fn((url: string, init?: RequestInit) => {
			if (isPending(url)) {
				return new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(new DOMException("aborted", "AbortError")),
					);
				});
			}
			return Promise.resolve({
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
			});
		});
		vi.stubGlobal("fetch", fetch);
		return fetch;
	}

	const detailsOf = ({store}: Pick<MapsightUiContext, "store">) =>
		(
			store?.getState() as unknown as {
				app: Record<string, FetchTextState | undefined>;
			}
		).app[DETAILS_CONTENT_STATE_KEY];

	const embedOptions = (
		selectedId: string,
		createOptions: CreateOptions,
	) => ({
		styleFunction: vi.fn(() => undefined),
		baseMapsightConfig: {
			map: {layers: {}},
			list: {featureSource: "pois"},
			featureSources: {
				pois: {type: "xhr-json" as const, url: sourceUrl},
			},
			featureSelections: {select: {features: [selectedId]}},
		},
		createOptions: {
			validateConfig: false,
			uiState: {map: {show: false}, list: {show: false}},
			renderer: () => "<p>ready</p>",
			...createOptions,
		},
	});

	function embedFor(selectedId: string, order: "listFirst" | "detailsFirst") {
		const list = ["awaitList", createAwaitListPlugin()] as const;
		const details = [
			"awaitDetails",
			createFeatureDetailsLoadedPlugin(),
		] as const;
		return nodeEmbed(
			embedOptions(selectedId, {
				baseUrl: "https://example.org",
				plugins:
					order === "listFirst"
						? [[...list], [...details]]
						: [[...details], [...list]],
			}),
		);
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

	it("leaves other origins to the browser, which loads them after hydration", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = stubFetch();
		const server = nodeEmbed(
			embedOptions("poi", {
				baseUrl: "https://host.example",
				plugins: createDefaultServerPlugins(),
			}),
		);

		expect(await render(server)).toBeUndefined();
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([sourceUrl]);
		expect(warn).toHaveBeenCalledOnce();
		expect(warn).toHaveBeenCalledWith(
			expect.stringMatching(
				/https:\/\/example\.org,.*createOptions\.detailsUrlOrigins/,
			),
		);

		const page = document.createElement("div");
		page.innerHTML = server.emitFragment({id: "embed"});
		browserEmbed(
			page.firstElementChild as HTMLElement,
			embedOptions("poi", {
				renderer: vi.fn(),
				plugins: [["featureDetails", createFeatureDetailsUrlPlugin()]],
			}),
		);
		expect(fetch).toHaveBeenLastCalledWith(detailsUrl);
	});

	it.each([
		["", undefined],
		[" with a document cache", createMemoryFeatureSourceCache()],
	])(
		"loads the details from a listed origin%s",
		async (_name, featureSourceCache) => {
			stubFetch();
			const server = nodeEmbed(
				embedOptions("poi", {
					baseUrl: "https://host.example",
					detailsUrlOrigins: ["https://example.org"],
					featureSourceCache,
					plugins: createDefaultServerPlugins(),
				}),
			);
			expect(await render(server)).toMatchObject({
				status: FETCH_TEXT_STATUS_SUCCESS,
				data: "<p>Open daily</p>",
			});
		},
	);

	it.each([
		["list source", sourceUrl, /list source "pois"/],
		["details document", detailsUrl, /details of the selected feature/],
	])(
		"renders what is there if the %s does not load in time",
		async (_name, pendingUrl, message) => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			stubFetch((url) => url === pendingUrl);
			const awaitTimeoutMs = 2000;
			const server = nodeEmbed(
				embedOptions("poi", {
					baseUrl: "https://example.org",
					plugins: createDefaultServerPlugins({
						renderAwaitListFeatureSourcesLoaded: {awaitTimeoutMs},
						renderAwaitFeatureDetailsLoaded: {awaitTimeoutMs},
					}),
				}),
			);
			const rendered = vi.fn();
			void server.renderAsync().then(rendered);

			await vi.advanceTimersByTimeAsync(1999);
			expect(rendered).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(1);
			expect(rendered).toHaveBeenCalledWith("<p>ready</p>");
			expect(warn).toHaveBeenCalledWith(expect.stringMatching(message));

			const state = server.getDehydratedState() as {
				app: Record<string, {url: string | null} | undefined>;
			};
			expect(
				state.app[DETAILS_CONTENT_STATE_KEY]?.url ?? null,
			).toBeNull();
		},
	);

	it("waits a minute by default and leaves no timer behind", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		let isPending = true;
		stubFetch((url) => isPending && url === sourceUrl);
		const embed = () => embedFor("poi", "listFirst");
		const rendered = vi.fn();
		void embed().renderAsync().then(rendered);
		await vi.advanceTimersByTimeAsync(59_999);
		expect(rendered).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(rendered).toHaveBeenCalledOnce();

		isPending = false;
		await render(embed());
		expect(vi.getTimerCount()).toBe(0);
	});

	it.each([
		[0, false],
		[Infinity, false],
		[Number.NaN, true],
	])("awaitTimeoutMs %s ends the wait: %s", async (awaitTimeoutMs, ends) => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		stubFetch(() => true);
		const rendered = vi.fn();
		void nodeEmbed(
			embedOptions("poi", {
				plugins: [
					["awaitList", createAwaitListPlugin({awaitTimeoutMs})],
				],
			}),
		)
			.renderAsync()
			.then(rendered);
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(rendered).toHaveBeenCalledTimes(ends ? 1 : 0);
	});

	describe("the end of renderAsync()", () => {
		const requestsOf = (fetch: ReturnType<typeof stubFetch>) =>
			fetch.mock.calls.map(([url]) => url);
		const success = {
			url: detailsUrl,
			status: FETCH_TEXT_STATUS_SUCCESS,
			data: "<p>Open daily</p>",
		};

		function serverEmbed(
			awaitTimeoutMs: number,
			createOptions: CreateOptions = {},
		) {
			return nodeEmbed(
				embedOptions("poi", {
					baseUrl: "https://example.org",
					...createOptions,
					plugins: [
						...createDefaultServerPlugins({
							renderAwaitListFeatureSourcesLoaded: {
								awaitTimeoutMs,
							},
							renderAwaitFeatureDetailsLoaded: {awaitTimeoutMs},
						}),
						...(createOptions.plugins ?? []),
					],
				}),
			);
		}

		it("aborts the details request before the page is rendered", async () => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			let isPending = true;
			const fetch = stubFetch((url) => isPending && url === detailsUrl);
			const detailsInHtml: unknown[] = [];
			const embed = serverEmbed(500, {
				renderer: () => {
					detailsInHtml.push(detailsOf(embed));
					return "<p>ready</p>";
				},
			});
			const first = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(500);
			await first;

			expect(fetch.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
			expect(vi.getTimerCount()).toBe(0);
			const empty = {url: null, status: null, data: null};
			expect(detailsInHtml).toEqual([expect.objectContaining(empty)]);

			// The end of the first request must not affect the second one.
			isPending = false;
			const second = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(100);
			await second;
			expect(detailsInHtml[1]).toMatchObject(success);
			expect(detailsOf(embed)).toMatchObject(success);
			expect(warn).toHaveBeenCalledOnce();
		});

		it("starts no details request for a source that answers later", async () => {
			vi.spyOn(console, "warn").mockImplementation(() => {});
			const answer = stubFetch();
			let sendSource = () => {};
			const fetch = vi.fn((url: string, init?: RequestInit) =>
				url === sourceUrl
					? new Promise((resolve) => {
							sendSource = () => resolve(answer(url));
						})
					: answer(url, init),
			);
			vi.stubGlobal("fetch", fetch);
			const embed = serverEmbed(500);
			const first = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(500);
			await first;
			sendSource();
			await vi.advanceTimersByTimeAsync(100);
			expect(requestsOf(fetch)).toEqual([sourceUrl]);
			expect(vi.getTimerCount()).toBe(0);

			const second = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(100);
			await second;
			expect(requestsOf(fetch)).toEqual([sourceUrl, detailsUrl]);
			expect(detailsOf(embed)).toMatchObject(success);
		});

		it("keeps loading details for render()", async () => {
			vi.spyOn(console, "warn").mockImplementation(() => {});
			let isPending = true;
			stubFetch((url) => isPending && url === detailsUrl);
			const embed = serverEmbed(500);
			const first = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(500);
			await first;

			isPending = false;
			expect(embed.render()).toBe("<p>ready</p>");
			expect(detailsOf(embed)?.status).toBe(FETCH_TEXT_STATUS_LOADING);
			expect(embed.getDehydratedState()).toMatchObject({
				app: {[DETAILS_CONTENT_STATE_KEY]: {url: null, status: null}},
			});
			await vi.advanceTimersByTimeAsync(100);
			expect(detailsOf(embed)).toMatchObject(success);
		});

		it.each([0, 500])(
			"leaves nothing behind if another plugin fails (awaitTimeoutMs %s)",
			async (awaitTimeoutMs) => {
				const warn = vi
					.spyOn(console, "warn")
					.mockImplementation(() => {});
				const fetch = stubFetch((url) => url === detailsUrl);
				const embed = serverEmbed(awaitTimeoutMs, {
					plugins: [
						[
							"failing",
							{
								beforeRender: () =>
									new Promise((_resolve, reject) => {
										setTimeout(
											() => reject(new Error("failed")),
											200,
										);
									}),
							},
						],
					],
				});
				const failed = expect(embed.renderAsync()).rejects.toThrow(
					"failed",
				);
				await vi.advanceTimersByTimeAsync(200);
				await failed;

				expect(fetch.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
				expect(vi.getTimerCount()).toBe(0);
				await vi.advanceTimersByTimeAsync(1000);
				expect(warn).not.toHaveBeenCalled();
			},
		);

		it.each<{
			start: string;
			plugins?: CreateOptions["plugins"];
			before?: (embed: ReturnType<typeof serverEmbed>) => void;
		}>([
			{
				start: "`afterCreate`",
				plugins: [
					[
						"early",
						{
							afterCreate: ({store}) => {
								store?.dispatch(
									setFeatureDetailsUrl(detailsUrl) as never,
								);
							},
						},
					],
				],
			},
			{
				start: "`render()`",
				before: (embed) => {
					embed.store?.dispatch(
						setFeatureDetailsUrl(detailsUrl) as never,
					);
					embed.render();
				},
			},
		])(
			"aborts a details request that started in $start",
			async ({plugins, before}) => {
				vi.spyOn(console, "warn").mockImplementation(() => {});
				const fetch = stubFetch((url) => url === detailsUrl);
				const embed = serverEmbed(500, {plugins});
				before?.(embed);
				expect(requestsOf(fetch)).toEqual([detailsUrl]);

				const rendered = embed.renderAsync();
				await vi.advanceTimersByTimeAsync(500);
				await rendered;
				expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
				expect(detailsOf(embed)).toMatchObject({
					url: null,
					status: null,
				});
				expect(vi.getTimerCount()).toBe(0);
			},
		);

		it("lets an earlier render go when another one starts", async () => {
			const fetch = stubFetch();
			const embed = serverEmbed(0);
			const first = embed.renderAsync();
			const second = embed.renderAsync();
			await vi.advanceTimersByTimeAsync(100);

			await expect(Promise.all([first, second])).resolves.toEqual([
				"<p>ready</p>",
				"<p>ready</p>",
			]);
			expect(requestsOf(fetch)).toEqual([sourceUrl, detailsUrl]);
			expect(detailsOf(embed)).toMatchObject(success);
		});

		it("tells the browser what to load, also with a very short limit", async () => {
			vi.spyOn(console, "warn").mockImplementation(() => {});
			stubFetch((url) => url === sourceUrl);
			const embed = serverEmbed(1);
			const snapshot = embed
				.renderAsync()
				.then(() => embed.getDehydratedState());
			await vi.advanceTimersByTimeAsync(50);

			const {featureSources} = (await snapshot) as {
				featureSources: Record<string, {isLoading?: boolean}>;
			};
			expect(
				Object.values(featureSources).map(({isLoading}) => isLoading),
			).toEqual([true]);
		});

		it("does not abort requests in browsers", async () => {
			vi.spyOn(console, "warn").mockImplementation(() => {});
			let isPending = true;
			const fetch = stubFetch((url) => isPending && url === detailsUrl);
			const options = embedOptions("poi", {
				plugins: createDefaultServerPlugins({
					renderAwaitFeatureDetailsLoaded: {awaitTimeoutMs: 500},
				}),
			});
			const context = create(
				null,
				options.styleFunction,
				options.baseMapsightConfig,
				options.createOptions,
			);
			const rendered = context.renderAsync?.({});
			await vi.advanceTimersByTimeAsync(500);
			await rendered;
			expect(fetch).toHaveBeenLastCalledWith(detailsUrl);
			expect(detailsOf(context)).toMatchObject({
				url: detailsUrl,
				status: FETCH_TEXT_STATUS_LOADING,
			});

			isPending = false;
			context.store?.dispatch(
				deselectAll(FEATURE_SELECTIONS, "select") as never,
			);
			context.store?.dispatch(
				selectExclusively(FEATURE_SELECTIONS, "select", "poi") as never,
			);
			expect(fetch).toHaveBeenCalledTimes(2);
		});
	});

	it("keeps the renders of embeds with the same plugins apart", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const answer = stubFetch();
		const delays: Record<string, number> = {
			"https://fast.example/pois.geojson": 100,
			"https://slow.example/pois.geojson": 300,
		};
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string, init?: RequestInit) => {
				await new Promise((resolve) => {
					setTimeout(resolve, delays[url] ?? 0);
				});
				return answer(url, init);
			}),
		);
		const plugins = createDefaultServerPlugins();
		const [slow, fast] = ["slow", "fast"].map((name) => {
			const options = embedOptions("poi", {
				baseUrl: "https://example.org",
				plugins,
			});
			options.baseMapsightConfig.featureSources.pois.url = `https://${name}.example/pois.geojson`;
			const embed = nodeEmbed(options);
			const rendered = vi.fn();
			void embed
				.renderAsync()
				.then(() => void rendered(detailsOf(embed)?.status));
			return rendered;
		});

		await vi.advanceTimersByTimeAsync(200);
		expect(fast).toHaveBeenCalledWith(FETCH_TEXT_STATUS_SUCCESS);
		expect(slow).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(200);
		expect(slow).toHaveBeenCalledWith(FETCH_TEXT_STATUS_SUCCESS);
		expect(warn).not.toHaveBeenCalled();
	});
});
