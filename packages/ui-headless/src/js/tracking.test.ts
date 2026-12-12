import {describe, expect, it, vi} from "vitest";

import {createHeadlessMapsightStore} from "./create-headless-app";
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
