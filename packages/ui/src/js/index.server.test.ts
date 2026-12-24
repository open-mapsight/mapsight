// @vitest-environment node
import {afterEach, expect, it, vi} from "vitest";

import {create} from "./index";
import {setFeatureDetailsUrl} from "./store/actions";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it.each([undefined, true, false])(
	"loads details from the listed origins without a window (isServer %s)",
	(isServer) => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const fetch = vi.fn((_url: string) => new Promise(() => {}));
		vi.stubGlobal("fetch", fetch);
		const {store} = create(
			null,
			() => undefined,
			{map: {layers: {}}},
			{
				baseUrl: "https://host.example",
				detailsUrlOrigins: ["https://data.example"],
				validateConfig: false,
			},
			isServer,
		);

		store?.dispatch(setFeatureDetailsUrl("https://other.example/1.html"));
		store?.dispatch(setFeatureDetailsUrl("https://data.example/1.html"));
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([
			"https://data.example/1.html",
		]);
	},
);
