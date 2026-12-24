import {afterEach, describe, expect, it, vi} from "vitest";

import {formatConfigProblems} from "@mapsight/core/schema";

import {findConfigProblems} from "./find-config-problems";
import {validateMapsightConfig} from "./validate";

const places = {type: "xhr-json", url: "/places.geojson"};

const placesLayer = (options: object = {featureSourceId: "places"}) => ({
	type: "VectorLayer",
	options: {source: {type: "VectorFeatureSource", options}},
});

const check = (config: unknown, isPartial?: boolean) =>
	formatConfigProblems(findConfigProblems(config, {isPartial}));

describe("findConfigProblems", () => {
	it("accepts a config without mistakes", () => {
		expect(
			check({
				map: {
					view: {center: [1168854, 6836369], zoom: 12, minZoom: null},
					layers: {
						base: {
							type: "TileLayer",
							metaData: {title: "Base", hostKey: 1},
							options: {
								source: {
									type: "OsmSource",
									options: {url: "/{z}"},
								},
							},
						},
						places: placesLayer(),
						custom: {
							type: "HostLayer",
							options: {
								source: {type: "HostSource", options: {url: 1}},
							},
						},
						other: placesLayer({
							featureSourceId: "elsewhere",
							featureSourcesControllerName: "hostSources",
						}),
					},
				},
				featureSources: {
					places,
					all: {type: "combined", featureSourceNames: ["places"]},
				},
				featureSelections: {select: {features: ["a", 1], max: 1}},
				list: {featureSource: "places"},
				hostSlice: {anything: true},
			}),
		).toBe("");
	});

	it.each([
		[
			"a misspelled top-level key",
			{featureSource: {places}},
			'featureSource: This key is unknown. Did you mean "featureSources"?',
		],
		[
			"misspelled layer keys",
			{
				map: {
					layers: {
						a: {
							type: "TileLayer",
							optoins: {},
							metaData: {titel: "A"},
						},
					},
				},
			},
			'map.layers.a.optoins: This key is unknown. Did you mean "options"?; map.layers.a.metaData.titel: This key is unknown. Did you mean "title"?',
		],
		[
			"a source URL that is not a string",
			{
				map: {
					layers: {
						a: {
							type: "TileLayer",
							options: {
								source: {type: "OsmSource", options: {url: 42}},
							},
						},
					},
				},
			},
			"map.layers.a.options.source.options.url: Invalid input: expected string, received number",
		],
		[
			"a feature source id that is not a string",
			{map: {layers: {a: placesLayer({featureSourceId: 5})}}},
			"map.layers.a.options.source.options.featureSourceId: Invalid input: expected string, received number",
		],
		[
			"a layer without a feature source",
			{map: {layers: {a: placesLayer({})}}},
			"map.layers.a.options.source.options.featureSourceId: Name the feature source that this layer shows.",
		],
		[
			"references to feature sources that do not exist",
			{
				map: {layers: {a: placesLayer({featureSourceId: "plcaes"})}},
				featureSources: {
					places,
					all: {type: "combined", featureSourceNames: ["trams"]},
				},
				list: {featureSource: "place"},
			},
			'map.layers.a.options.source.options.featureSourceId: There is no feature source "plcaes". Did you mean "places"?; featureSources.all.featureSourceNames.0: There is no feature source "trams".; list.featureSource: There is no feature source "place". Did you mean "places"?',
		],
		[
			"a remote source without a URL",
			{featureSources: {places: {type: "xhr-json"}}},
			'featureSources.places.url: A source of the type "xhr-json" needs a URL.',
		],
		[
			"a view with values of the wrong type",
			{map: {view: {center: "10,52", zoom: "ten"}}},
			"map.view.center: Invalid input: expected array, received string; map.view.zoom: Invalid input: expected number, received string",
		],
		[
			"a selection without a list of features",
			{featureSelections: {select: {features: "a"}}},
			"featureSelections.select.features: Invalid input: expected array, received string",
		],
		[
			"a pause for a source that does not refresh",
			{featureSources: {places: {...places, pauseWhenHidden: true}}},
			'featureSources.places.pauseWhenHidden: This has no effect without "doRefresh" and "timer", because the source does not refresh.',
		],
		[
			"data that is out of date before each refresh",
			{
				featureSources: {
					places: {
						...places,
						doRefresh: true,
						timer: 60000,
						staleAfter: 60000,
					},
				},
			},
			'featureSources.places.staleAfter: This has to be longer than "timer". Otherwise the data is out of date before each refresh.',
		],
		[
			"a limit for the age of a combined source",
			{
				featureSources: {
					places,
					all: {
						type: "combined",
						featureSourceNames: ["places"],
						staleAfter: 60000,
					},
				},
			},
			"featureSources.all.staleAfter: This has no effect here. Set it for the sources that this one combines.",
		],
		[
			"an interval of vector tiles that is not a number",
			{
				map: {
					layers: {
						a: {
							type: "VectorTileLayer",
							options: {
								source: {
									type: "VectorTileSource",
									options: {doRefresh: true, timer: "60000"},
								},
							},
						},
					},
				},
			},
			"map.layers.a.options.source.options.timer: Invalid input: expected number, received string",
		],
	])("finds %s", (_name, config, message) => {
		expect(check(config)).toBe(message);
	});

	it("accepts live data with a pause and a limit for its age", () => {
		const config = {
			featureSources: {
				places: {
					...places,
					doRefresh: true,
					timer: 60000,
					pauseWhenHidden: true,
					staleAfter: 180000,
				},
			},
		};
		expect(validateMapsightConfig(config, {strict: true})).toEqual(config);
		expect(check(config)).toBe("");
	});

	it("does not check settings that the existing state may complete", () => {
		const config = {featureSources: {places: {pauseWhenHidden: true}}};
		expect(check(config)).not.toBe("");
		expect(check(config, true)).toBe("");
	});

	it("does not check references in an update of an existing state", () => {
		const config = {
			map: {layers: {places: placesLayer()}},
			list: {featureSource: "places"},
		};
		expect(check(config)).not.toBe("");
		expect(check(config, true)).toBe("");
	});

	it.each([undefined, null, "config", {map: null, featureSources: []}])(
		"copes with %j",
		(config) => {
			expect(check(config)).toBe("");
		},
	);
});

describe("validateMapsightConfig", () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

	afterEach(() => {
		warn.mockClear();
		vi.unstubAllEnvs();
	});

	const config = {featureSource: {places}};

	it("warns about probable mistakes in development and keeps the config", () => {
		vi.stubEnv("NODE_ENV", "development");
		expect(validateMapsightConfig(config, {context: "create()"})).toEqual(
			config,
		);
		expect(warn.mock.calls).toEqual([
			[
				"[mapsight] Please check this config:",
				'[create()] featureSource: This key is unknown. Did you mean "featureSources"?',
			],
		]);
	});

	it("neither warns nor throws in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(validateMapsightConfig(config, {strict: true})).toEqual(config);
		expect(warn).not.toHaveBeenCalled();
	});
});
