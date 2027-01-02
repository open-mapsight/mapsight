import {describe, expect, it} from "vitest";

import {
	parseTrimDehydratedState,
	trimDehydratedState,
	trimDehydratedStateInFragment,
	trimNormalizedRenderResult,
} from "./dehydrated-state.ts";
import {extractStateFromFragment} from "./v1.ts";

function makeFeature(id: string, title = id) {
	return {
		type: "Feature",
		id,
		geometry: {type: "Point", coordinates: [10, 52]},
		properties: {title},
	};
}

describe("parseTrimDehydratedState", () => {
	it("defaults to false (opt-in)", () => {
		expect(parseTrimDehydratedState(undefined)).toBe(false);
		expect(parseTrimDehydratedState("")).toBe(false);
		expect(parseTrimDehydratedState("false")).toBe(false);
		expect(parseTrimDehydratedState("0")).toBe(false);
		expect(parseTrimDehydratedState(false)).toBe(false);
	});

	it("accepts true and 1", () => {
		expect(parseTrimDehydratedState(true)).toBe(true);
		expect(parseTrimDehydratedState("true")).toBe(true);
		expect(parseTrimDehydratedState(" TRUE ")).toBe(true);
		expect(parseTrimDehydratedState("1")).toBe(true);
	});

	it("rejects invalid values", () => {
		for (const bad of ["yes", "no", "on", "2", "invalid"]) {
			expect(() => parseTrimDehydratedState(bad)).toThrow(
				/Invalid MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE/,
			);
		}
	});
});

describe("trimDehydratedState", () => {
	it("removes derived ids and featuresById without mutating the input or dropping essential fields", () => {
		const f1 = makeFeature("a", "Alpha");
		const f2 = makeFeature("constructor", "Proto Key");
		const collection = {
			type: "FeatureCollection",
			features: [f1, f2],
			crs: {type: "name", properties: {name: "EPSG:4326"}},
		};
		const history = {past: [{data: collection}], future: []};
		const original = {
			map: {layers: {osm: {type: "TileLayer"}}},
			featureSources: {
				places: {
					type: "xhr-json",
					url: "https://data.example.test/places.geojson",
					data: collection,
					featuresKey: "abc123",
					featuresCount: 2,
					ids: ["a", "constructor"],
					featuresById: {a: f1, constructor: f2},
					lastUpdate: 1_700_000_000_000,
					loadedAt: 1_700_000_000_000,
					lastActionType: "DATA_LOADED",
					isLoading: false,
					requestId: 1,
					dataHistory: history,
				},
				combinedList: {
					type: "combined",
					featureSourceNames: ["places"],
					data: collection,
					ids: ["a", "constructor"],
					featuresById: {a: f1, constructor: f2},
				},
				unloaded: {
					type: "xhr-json",
					url: "https://data.example.test/slow.geojson",
					data: null,
					isLoading: true,
				},
			},
			app: {title: "Demo"},
			__mapsightSsrSnapshot: {version: 1, deletedPaths: []},
		};

		const trimmed = trimDehydratedState(original);
		expect(trimmed).not.toBe(original);
		expect(Object.hasOwn(trimmed.featureSources.places, "ids")).toBe(false);
		expect(
			Object.hasOwn(trimmed.featureSources.places, "featuresById"),
		).toBe(false);
		expect(Object.hasOwn(trimmed.featureSources.combinedList, "ids")).toBe(
			false,
		);
		expect(
			Object.hasOwn(trimmed.featureSources.combinedList, "featuresById"),
		).toBe(false);

		// Essential fields preserved verbatim
		expect(trimmed.featureSources.places.data).toBe(collection);
		expect(trimmed.featureSources.places.featuresKey).toBe("abc123");
		expect(trimmed.featureSources.places.featuresCount).toBe(2);
		expect(trimmed.featureSources.places.dataHistory).toBe(history);
		expect(trimmed.featureSources.combinedList.data).toBe(collection);
		expect(trimmed.featureSources.unloaded).toBe(
			original.featureSources.unloaded,
		);
		expect(trimmed.map).toBe(original.map);
		expect(trimmed.app).toBe(original.app);
		expect(trimmed.__mapsightSsrSnapshot).toBe(
			original.__mapsightSsrSnapshot,
		);

		// Original input untouched
		expect(original.featureSources.places.ids).toEqual([
			"a",
			"constructor",
		]);
		expect(original.featureSources.places.featuresById.a).toBe(f1);

		// Idempotent: second call returns the same reference
		expect(trimDehydratedState(trimmed)).toBe(trimmed);
	});

	it("preserves states without rebuildable feature-source indexes", () => {
		for (const state of [
			null,
			undefined,
			"text",
			42,
			[],
			{},
			{app: {ssr: "stub"}},
			{featureSources: null},
			// Missing `data` property: cannot safely rebuild indexes
			{featureSources: {custom: {ids: ["x"], featuresById: {x: {}}}}},
		]) {
			expect(trimDehydratedState(state)).toBe(state);
		}
	});
});

describe("trimDehydratedStateInFragment & trimNormalizedRenderResult", () => {
	function encodeAttr(json: string): string {
		return json
			.replaceAll("&", "&amp;")
			.replaceAll("'", "&#39;")
			.replaceAll('"', "&quot;")
			.replaceAll("<", "&lt;");
	}

	it("trims single-quoted and double-quoted data-dehydrated-state attributes while preserving HTML", () => {
		const f1 = makeFeature("p1", "O'Reilly <Cafe> & Co.");
		const state = {
			map: {
				layers: {
					osm: {
						attribution:
							'<a href="https://www.openstreetmap.org/copyright">OSM</a>',
					},
				},
			},
			featureSources: {
				places: {
					type: "xhr-json",
					data: {type: "FeatureCollection", features: [f1]},
					ids: ["p1"],
					featuresById: {p1: f1},
				},
			},
		};
		const inner =
			'<div class="ms3-wrapper"><span>data-dehydrated-state="{&quot;untouched&quot;:true}"</span></div>';

		const singleQuoted = `<div id="embed-1" class="mapsight-embed" data-note="a > b" data-dehydrated-state='${encodeAttr(JSON.stringify(state))}'>${inner}</div>`;
		const doubleQuoted = `<div id="embed-1" class="mapsight-embed" data-note="a > b" data-dehydrated-state="${encodeAttr(JSON.stringify(state))}">${inner}</div>`;

		const trimmedSingle = trimDehydratedStateInFragment(singleQuoted);
		const trimmedDouble = trimDehydratedStateInFragment(doubleQuoted);

		expect(trimmedSingle).toContain("data-dehydrated-state='");
		expect(trimmedDouble).toContain('data-dehydrated-state="');
		expect(trimmedSingle.endsWith(`>${inner}</div>`)).toBe(true);
		expect(trimmedDouble.endsWith(`>${inner}</div>`)).toBe(true);
		expect(trimmedSingle.length).toBeLessThan(singleQuoted.length);
		expect(trimmedDouble.length).toBeLessThan(doubleQuoted.length);

		const expectedState = trimDehydratedState(state);
		expect(extractStateFromFragment(trimmedSingle)).toEqual(expectedState);
		expect(extractStateFromFragment(trimmedDouble)).toEqual(expectedState);
	});

	it("leaves fragments unchanged when no derived indexes or no valid attribute exist", () => {
		const noAttr =
			'<div id="embed-1"><p>data-dehydrated-state="{}"</p></div>';
		expect(trimDehydratedStateInFragment(noAttr)).toBe(noAttr);

		const malformed =
			'<div id="embed-1" data-dehydrated-state="{not-json"></div>';
		expect(trimDehydratedStateInFragment(malformed)).toBe(malformed);

		const alreadyTrimmed =
			'<div id="embed-1" data-dehydrated-state="{&quot;app&quot;:{&quot;title&quot;:&quot;ok&quot;}}"></div>';
		expect(trimDehydratedStateInFragment(alreadyTrimmed)).toBe(
			alreadyTrimmed,
		);
	});

	it("trims both html and state in trimNormalizedRenderResult", () => {
		const f1 = makeFeature("p1", "Place 1");
		const state = {
			featureSources: {
				places: {
					type: "local",
					data: {type: "FeatureCollection", features: [f1]},
					ids: ["p1"],
					featuresById: {p1: f1},
				},
			},
		};
		const html = `<div id="embed-1" data-dehydrated-state='${encodeAttr(JSON.stringify(state))}'><div>body</div></div>`;
		const trimmed = trimNormalizedRenderResult({html, state});

		expect(trimmed.state).toEqual(trimDehydratedState(state));
		expect(extractStateFromFragment(trimmed.html)).toEqual(trimmed.state);
		expect(trimmed.html).toContain("<div>body</div>");
		// Fast path (state already extracted from fragment) produces identical output
		expect(trimNormalizedRenderResult({html, state}, true)).toEqual(
			trimmed,
		);
	});
});
