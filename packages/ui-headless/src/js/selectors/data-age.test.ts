import {describe, expect, it} from "vitest";

import {dataAgeSelector} from "./data-age";

const layer = (featureSourceId: string, options: object = {}) => ({
	type: "VectorLayer",
	options: {
		source: {
			type: "VectorFeatureSource",
			options: {featureSourceId, ...options},
		},
	},
});

const source = (loadedAt: number | null, staleAfter?: number) => ({
	type: "xhr-json",
	loadedAt,
	staleAfter,
});

function createState({
	visibleLayers,
	layers = {},
	featureSources = {},
	...rest
}: {
	visibleLayers?: string[];
	layers?: object;
	featureSources?: object;
	[key: string]: unknown;
}) {
	return {map: {visibleLayers, layers}, featureSources, ...rest};
}

describe("dataAgeSelector", () => {
	it("describes the source of a visible layer", () => {
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["docks"],
					layers: {docks: layer("docks")},
					featureSources: {docks: source(1000, 60)},
				}),
			),
		).toEqual({loadedAt: 1000, staleAt: 1060});
	});

	it("takes the oldest data and the first limit of several sources", () => {
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["docks", "events"],
					layers: {docks: layer("docks"), events: layer("events")},
					featureSources: {
						docks: source(1000, 60),
						events: source(500, 9000),
					},
				}),
			),
		).toEqual({loadedAt: 500, staleAt: 1060});
	});

	it("counts a combined source through its members", () => {
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["all"],
					layers: {all: layer("all")},
					featureSources: {
						all: {
							type: "combined",
							// A source that contains itself must not hang.
							featureSourceNames: [
								"docks",
								"events",
								"all",
								"gone",
							],
							loadedAt: 1,
							staleAfter: 1,
						},
						docks: source(1000, 60),
						events: source(500),
					},
				}),
			),
		).toEqual({loadedAt: 1000, staleAt: 1060});
	});

	it("leaves out a failed member, like its combined source does", () => {
		const featureSources = {
			all: {
				type: "combined",
				featureSourceNames: ["docks", "events"],
			},
			docks: {...source(500, 60), error: new Error("HTTP 503")},
			events: source(1000, 60),
		};
		const layers = {all: layer("all"), docks: layer("docks")};
		expect(
			dataAgeSelector(
				createState({visibleLayers: ["all"], layers, featureSources}),
			),
		).toEqual({loadedAt: 1000, staleAt: 1060});
		// A layer of its own still shows the old data.
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["all", "docks"],
					layers,
					featureSources,
				}),
			),
		).toEqual({loadedAt: 500, staleAt: 560});
	});

	it("reads the sources of the controller that the layer names", () => {
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["docks"],
					layers: {
						docks: layer("docks", {
							featureSourcesControllerName: "hostSources",
						}),
					},
					featureSources: {docks: source(1, 1)},
					hostSources: {docks: source(1000, 60)},
				}),
			),
		).toEqual({loadedAt: 1000, staleAt: 1060});
	});

	it.each([
		["the layer is hidden", {visibleLayers: []}],
		["the map has not drawn anything yet", {visibleLayers: undefined}],
		[
			"the source has no `staleAfter`",
			{featureSources: {docks: source(1)}},
		],
		[
			"the source has not been loaded",
			{featureSources: {docks: source(null, 60)}},
		],
		["the source does not exist", {featureSources: {}}],
		[
			"the layer has another kind of source",
			{layers: {docks: {type: "TileLayer", options: {source: {}}}}},
		],
	])("says nothing when %s", (_name, change) => {
		expect(
			dataAgeSelector(
				createState({
					visibleLayers: ["docks"],
					layers: {docks: layer("docks")},
					featureSources: {docks: source(1000, 60)},
					...change,
				}),
			),
		).toBeNull();
	});

	it("copes with a state without a map", () => {
		expect(dataAgeSelector({})).toBeNull();
	});
});
