import {afterEach, describe, expect, it, vi} from "vitest";

import {removeKey, set} from "@mapsight/core/lib/base/actions";
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {whenFeatureSourceSettled} from "@mapsight/core/lib/feature-sources/when-settled";

import {features} from "./config";
import {plain, xhrJson} from "./config/feature/sources";
import {createHeadlessMapsightStore} from "./create-headless-app";
import type {SourceStatusEvent} from "./source-status";
import {filterListQuery, search} from "./store/actions";
import type {MapsightTrackingEvent} from "./tracking";
import {track} from "./tracking";

describe("tracking", () => {
	it("passes list and map searches to the tracking handler", () => {
		const events: MapsightTrackingEvent[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(() => new Promise(() => {})),
		);
		try {
			const {store} = createHeadlessMapsightStore(
				{},
				{tracking: (event) => events.push(event)},
			);

			store.dispatch(filterListQuery("garage"));
			store.dispatch(filterListQuery(""));
			store.dispatch(search("main street"));

			expect(events).toEqual([
				{type: "search", source: "list", query: "garage"},
				{type: "search", source: "map", query: "main street"},
			]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("tracks nothing without a handler", () => {
		const {store} = createHeadlessMapsightStore();
		expect(() =>
			store.dispatch(track({type: "search", source: "list", query: "x"})),
		).not.toThrow();
	});

	it("keeps dispatching when the handler throws", () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		try {
			const {store} = createHeadlessMapsightStore(
				{},
				{
					tracking: () => {
						throw new Error("analytics down");
					},
				},
			);

			store.dispatch(filterListQuery("garage"));

			expect(store.getState().app.listQuery).toBe("garage");
			expect(consoleError).toHaveBeenCalledOnce();
		} finally {
			consoleError.mockRestore();
		}
	});
});

describe("feature source status", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function setup() {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetchMock = vi.fn<typeof fetch>();
		vi.stubGlobal("fetch", fetchMock);
		const events: SourceStatusEvent[] = [];
		const {store} = createHeadlessMapsightStore(
			features({
				places: xhrJson("/places.json?key=secret"),
				notes: plain(),
			}),
			{onSourceStatus: (event) => events.push(event)},
		);
		return {
			events,
			fetchMock,
			store,
			async reload(id = "places") {
				store.dispatch(
					load("featureSources", id, {forceRefresh: true}),
				);
				await whenFeatureSourceSettled(store, "featureSources", id, {
					after: "next-completion",
					timeoutMs: 1000,
				});
			},
		};
	}
	const answer = (status: number, body: unknown = {}) =>
		Promise.resolve(new Response(JSON.stringify(body), {status}));
	const collection = {type: "FeatureCollection", features: []};

	it("reports a source once when it breaks and once when it works again", async () => {
		const {events, fetchMock, reload} = setup();

		fetchMock.mockImplementation(() => answer(200, collection));
		await reload();
		expect(events).toEqual([]);

		fetchMock.mockImplementation(() => answer(503));
		await reload();
		await reload();
		const error = {
			type: "sourceError",
			sourceId: "places",
			httpStatus: 503,
		};
		expect(events).toEqual([error]);

		fetchMock.mockImplementation(() => answer(200, collection));
		await reload();
		await reload();
		expect(events).toEqual([
			error,
			{type: "sourceRecovered", sourceId: "places"},
		]);
		expect(fetchMock).toHaveBeenCalledTimes(5);
	});

	it("leaves out the status if there was no answer", async () => {
		const {events, fetchMock, reload} = setup();
		fetchMock.mockRejectedValue(new TypeError("fetch failed"));
		await reload();
		expect(events).toEqual([{type: "sourceError", sourceId: "places"}]);
	});

	it("ignores sources without a URL", async () => {
		const {events, reload, store} = setup();
		await reload("notes");
		expect(store.getState().featureSources?.notes?.error).toBe("no data");
		expect(events).toEqual([]);
	});

	it("ignores the result of a replaced request", async () => {
		const {events, fetchMock, reload, store} = setup();
		let failFirst = () => {};
		fetchMock.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					failFirst = () => reject(new TypeError("fetch failed"));
				}),
		);
		store.dispatch(load("featureSources", "places"));
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

		fetchMock.mockImplementation(() => answer(200, collection));
		await reload();
		failFirst();
		await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
		expect(events).toEqual([]);
	});

	it("forgets broken state when a source is removed and re-added", async () => {
		const {events, fetchMock, reload, store} = setup();
		fetchMock.mockImplementation(() => answer(503));
		await reload();
		expect(events).toEqual([
			{type: "sourceError", sourceId: "places", httpStatus: 503},
		]);

		store.dispatch(removeKey(["featureSources", "places"]));
		store.dispatch(
			set(["featureSources", "places"], {
				type: "xhr-json",
				url: "/places.json",
				data: null,
				lastUpdate: null,
				lastActionType: null,
			}),
		);

		fetchMock.mockImplementation(() => answer(200, collection));
		await reload();
		expect(events).toEqual([
			{type: "sourceError", sourceId: "places", httpStatus: 503},
		]);

		fetchMock.mockImplementation(() => answer(502));
		await reload();
		expect(events).toEqual([
			{type: "sourceError", sourceId: "places", httpStatus: 503},
			{type: "sourceError", sourceId: "places", httpStatus: 502},
		]);
	});
});
