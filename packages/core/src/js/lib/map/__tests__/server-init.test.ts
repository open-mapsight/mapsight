// @vitest-environment node
import {afterEach, expect, it, vi} from "vitest";

import {createMapsightStore} from "@/index";
import type {BaseController} from "@/lib/base/controller";
import {MapController} from "@/lib/map/controller";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("sets up the state without messages if there is no document", () => {
	vi.stubGlobal("document", undefined);
	const spies = (["info", "warn", "error"] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => {}),
	);

	const store = createMapsightStore(
		{map: new MapController("map") as unknown as BaseController},
		{},
		{
			map: {
				view: {center: [0, 0], zoom: 1},
				layers: {
					base: {
						type: "VectorLayer",
						group: "base",
						options: {source: {type: "VectorSource", options: {}}},
					},
				},
			},
		},
	);

	expect(store.getState()).toHaveProperty("map.layers.base");
	for (const spy of spies) {
		expect(spy.mock.calls).toEqual([]);
	}
});
