import {afterEach, describe, expect, it} from "vitest";

import {matomoTracking} from "./matomo-tracking";

type PiwikWindow = Window & {_paq?: Array<unknown>};

describe("matomoTracking", () => {
	afterEach(() => {
		delete (window as PiwikWindow)._paq;
	});

	it("sends searches as site searches with the historical categories", () => {
		matomoTracking({type: "search", source: "list", query: "garage"});
		matomoTracking({type: "search", source: "map", query: "main street"});

		expect((window as PiwikWindow)._paq).toEqual([
			["trackSiteSearch", "garage", "FilterList", false],
			["trackSiteSearch", "main street", "MapsightToolbarSearch", false],
		]);
	});
});
