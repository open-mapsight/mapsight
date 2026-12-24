import Feature from "ol/Feature";
import type OlMap from "ol/Map";
import Point from "ol/geom/Point";
import LayerGroup from "ol/layer/Group";
import VectorLayer from "ol/layer/Vector";
import {get as getProjection} from "ol/proj";
import VectorSource from "ol/source/Vector";

import {describe, expect, it, vi} from "vitest";

import {set} from "@/lib/base/actions";
import {select, selectExclusively} from "@/lib/feature-selections/actions";
import {removeFeatureSource, setData} from "@/lib/feature-sources/actions";
import {removeLayer} from "@/lib/map/actions";
import VectorFeatureSource from "@/lib/map/lib/VectorFeatureSource/VectorFeatureSource";
import type VectorTileSource from "@/lib/map/lib/VectorTileSource";
import {getIdForLayer} from "@/lib/map/lib/tagLayer";
import type {LayerState} from "@/lib/map/types";
import {di} from "@/ol-proxy";
import LazyMapboxVectorLayer from "@/ol-proxy/definitions/layer/LazyMapboxVectorLayer";
import MapboxVectorLayer from "@/ol-proxy/definitions/layer/MapboxVectorLayer";
import VectorTileLayerDefinition from "@/ol-proxy/definitions/layer/VectorTileLayer";
import VectorTileSourceDefinition from "@/ol-proxy/definitions/source/VectorTileSource";
import {createHighlightTestMap} from "@/test/create-highlight-test-map";

function collection(...ids: string[]) {
	return {
		type: "FeatureCollection" as const,
		features: ids.map((id, index) => ({
			id,
			type: "Feature" as const,
			properties: {},
			geometry: {
				type: "Point" as const,
				coordinates: [index * 10, 0] as [number, number],
			},
		})),
	};
}

/** A layer on the `pois` feature source whose source animates the map. */
const animatingLayer = (
	animation: Record<string, unknown> = {fitAllFeaturesInView: true},
): LayerState => ({
	type: "VectorLayer",
	options: {
		// not rendered: the DOM test environment has no canvas
		visible: false,
		source: {
			type: "VectorFeatureSource",
			options: {
				featureSourceId: "pois",
				featureSourcesControllerName: "featureSources",
				featureSelectionsControllerName: "featureSelections",
				canCluster: false,
				...animation,
			},
		},
		selections: {mouseover: "highlight"},
	},
});

function findOlLayer(map: OlMap, id: string): VectorLayer {
	for (const layer of map.getAllLayers()) {
		if (getIdForLayer(layer) === id) {
			return layer as VectorLayer;
		}
	}
	throw new Error(`Layer ${id} not found`);
}

function setup(animation?: Record<string, unknown>) {
	const context = createHighlightTestMap();
	context.store.dispatch(
		set(["map", "layers", "pois", "options", "visible"], false),
	);
	const fit = vi.spyOn(context.mapController, "fitMapViewToFeatures");
	context.store.dispatch(
		set(["map", "layers", "animated"], animatingLayer(animation)),
	);
	const source = findOlLayer(context.map, "animated").getSource();
	if (!(source instanceof VectorFeatureSource)) {
		throw new Error("Expected a VectorFeatureSource");
	}
	return {...context, fit, source};
}

describe("tearing down the source of a removed layer", () => {
	it("stops the refreshing of vector tiles", () => {
		vi.useFakeTimers();
		try {
			di.injectDefinitions([
				VectorTileLayerDefinition,
				VectorTileSourceDefinition,
			]);
			const {store, map} = createHighlightTestMap();
			store.dispatch(
				set(["map", "layers", "tiles"], {
					type: "VectorTileLayer",
					options: {
						visible: false,
						source: {
							type: "VectorTileSource",
							options: {
								url: "https://tiles.example/{z}/{x}/{y}.pbf",
								timer: 1000,
								doRefresh: true,
							},
						},
					},
				}),
			);
			const source = findOlLayer(
				map,
				"tiles",
			).getSource() as unknown as VectorTileSource;
			source.getTile(0, 0, 0, 1, getProjection("EPSG:3857")!);
			const refresh = vi.spyOn(source, "refresh");

			store.dispatch(removeLayer("map", "tiles"));
			vi.advanceTimersByTime(10_000);
			expect(refresh).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("stops fitting the map to new data of the still existing feature source", () => {
		const {store, fit} = setup();

		store.dispatch(setData("featureSources", "pois", collection("a")));
		expect(fit).toHaveBeenCalledTimes(1);

		store.dispatch(removeLayer("map", "animated"));
		store.dispatch(setData("featureSources", "pois", collection("a", "b")));

		expect(fit).toHaveBeenCalledTimes(1);
	});

	it("stops fitting the map to selected features", () => {
		const {store, fit} = setup({
			fitFeaturesInViewSelections: ["highlight"],
		});
		store.dispatch(setData("featureSources", "pois", collection("a", "b")));
		fit.mockClear();

		store.dispatch(removeLayer("map", "animated"));
		store.dispatch(select("featureSelections", "highlight", "a"));

		expect(fit).not.toHaveBeenCalled();
	});

	it("does not sync features into the removed source any more", () => {
		const {store, source} = setup();
		store.dispatch(setData("featureSources", "pois", collection("a")));
		expect(source.getFeatures()).toHaveLength(1);
		const refresh = vi.spyOn(source, "refresh");

		store.dispatch(removeLayer("map", "animated"));
		store.dispatch(setData("featureSources", "pois", collection("a", "b")));
		store.dispatch(select("featureSelections", "highlight", "a"));

		expect(refresh).not.toHaveBeenCalled();
		expect(source.getFeatures()).toHaveLength(0);
	});

	it("detaches the retired vector and overlay sources from a shared feature", () => {
		const setMap = vi.spyOn(VectorLayer.prototype, "setMap");
		try {
			const {store, map, mapController, source} = setup();
			const retiredLayer = findOlLayer(map, "animated");
			const overlay = setMap.mock.contexts.find(
				(layer): layer is VectorLayer =>
					layer instanceof VectorLayer &&
					getIdForLayer(layer) === "animated",
			);
			const overlaySource = overlay?.getSource();
			if (!(overlaySource instanceof VectorSource)) {
				throw new Error("Expected a vector selection overlay");
			}
			store.dispatch(setData("featureSources", "pois", collection("a")));
			const feature = source.getFeatureById("a");
			const sibling = findOlLayer(map, "pois").getSource();
			if (
				!(feature instanceof Feature) ||
				!(sibling instanceof VectorFeatureSource)
			) {
				throw new Error("Expected a shared vector feature");
			}
			expect(sibling.getFeatureById("a")).toBe(feature);
			const overlayOnly = new Feature(new Point([10, 0]));
			mapController.moveFeatureToOverlay(retiredLayer, feature);
			mapController.moveFeatureToOverlay(retiredLayer, overlayOnly);
			expect(overlaySource.getFeatures()).toEqual([feature, overlayOnly]);

			store.dispatch(removeLayer("map", "animated"));
			const sourceRevision = source.getRevision();
			const overlayRevision = overlaySource.getRevision();
			const siblingRevision = sibling.getRevision();
			feature.changed();
			overlayOnly.changed();

			expect(source.getRevision()).toBe(sourceRevision);
			expect(overlaySource.getRevision()).toBe(overlayRevision);
			expect(sibling.getRevision()).toBeGreaterThan(siblingRevision);
			expect(source.getFeatures()).toEqual([]);
			expect(overlaySource.getFeatures()).toEqual([]);
			expect(sibling.getFeatureById("a")).toBe(feature);
			expect(store.getState()).toHaveProperty("featureSources.pois.ids", [
				"a",
			]);
		} finally {
			setMap.mockRestore();
		}
	});

	it("starts a new layer empty when its deleted feature source ID is reused", () => {
		const {store, map, source} = setup();
		store.dispatch(setData("featureSources", "pois", collection("old")));
		expect(source.getFeatures().map((feature) => feature.getId())).toEqual([
			"old",
		]);

		store.dispatch(removeLayer("map", "animated"));
		store.dispatch(removeLayer("map", "pois"));
		store.dispatch(removeFeatureSource("featureSources", "pois"));
		store.dispatch(
			set(["featureSources", "pois"], {type: "local", data: null}),
		);
		store.dispatch(set(["map", "layers", "animated"], animatingLayer()));

		const replacement = findOlLayer(map, "animated").getSource();
		if (!(replacement instanceof VectorFeatureSource)) {
			throw new Error("Expected a replacement VectorFeatureSource");
		}
		expect(replacement.getFeatures()).toEqual([]);

		store.dispatch(setData("featureSources", "pois", collection("new")));
		expect(
			replacement.getFeatures().map((feature) => feature.getId()),
		).toEqual(["new"]);
	});

	it("keeps the surviving layer's display without passing it to a new layer", () => {
		const {store, map, source: sibling} = setup();
		store.dispatch(set(["map", "layers", "recreated"], animatingLayer()));
		store.dispatch(setData("featureSources", "pois", collection("old")));
		expect(sibling.getFeatureById("old")).toBeTruthy();

		store.dispatch(removeLayer("map", "recreated"));
		store.dispatch(removeFeatureSource("featureSources", "pois"));
		expect(sibling.getFeatureById("old")).toBeTruthy();
		store.dispatch(
			set(["featureSources", "pois"], {type: "local", data: null}),
		);
		store.dispatch(set(["map", "layers", "recreated"], animatingLayer()));

		const replacement = findOlLayer(map, "recreated").getSource();
		if (!(replacement instanceof VectorFeatureSource)) {
			throw new Error("Expected a replacement VectorFeatureSource");
		}
		expect(replacement.getFeatures()).toEqual([]);
		expect(sibling.getFeatureById("old")).toBeTruthy();

		store.dispatch(setData("featureSources", "pois", collection("new")));
		for (const source of [sibling, replacement]) {
			expect(
				source.getFeatures().map((feature) => feature.getId()),
			).toEqual(["new"]);
		}
	});

	it.each([true, false])(
		"applies a queued edit only to its original source (source removed: %s)",
		(removeSource) => {
			vi.useFakeTimers();
			try {
				const {store, source} = setup();
				const feature = new Feature(new Point([0, 0]));
				feature.setId("edit");
				source.addFeature(feature);

				store.dispatch(removeLayer("map", "animated"));
				if (removeSource) {
					store.dispatch(
						removeFeatureSource("featureSources", "pois"),
					);
					store.dispatch(
						set(["featureSources", "pois"], {
							type: "local",
							data: null,
						}),
					);
				} else {
					store.dispatch(
						setData("featureSources", "pois", collection("new")),
					);
				}

				vi.runAllTimers();
				expect(store.getState()).toHaveProperty(
					"featureSources.pois.ids",
					removeSource ? undefined : ["new", "edit"],
				);
			} finally {
				vi.useRealTimers();
			}
		},
	);

	it("does not react to map size changes any more", () => {
		const {store, fit} = setup({keepAllFeaturesInView: true});
		store.dispatch(setData("featureSources", "pois", collection("a")));
		fit.mockClear();
		store.dispatch(set(["map", "size"], [500, 500]));
		expect(fit).toHaveBeenCalledTimes(1);

		store.dispatch(removeLayer("map", "animated"));
		fit.mockClear();
		store.dispatch(set(["map", "size"], [600, 600]));

		expect(fit).not.toHaveBeenCalled();
	});

	it("keeps a second layer on the same feature source working", () => {
		const {store, map, fit} = setup();
		store.dispatch(set(["map", "layers", "second"], animatingLayer()));
		const second = findOlLayer(
			map,
			"second",
		).getSource() as VectorFeatureSource;

		store.dispatch(setData("featureSources", "pois", collection("a")));
		expect(fit).toHaveBeenCalledTimes(2);
		fit.mockClear();

		store.dispatch(removeLayer("map", "animated"));
		store.dispatch(setData("featureSources", "pois", collection("a", "b")));

		expect(fit).toHaveBeenCalledTimes(1);
		expect(second.getFeatures()).toHaveLength(2);
	});

	it("keeps the original layer working when only a sibling is removed", () => {
		const {store, source, fit} = setup();
		store.dispatch(set(["map", "layers", "second"], animatingLayer()));
		store.dispatch(removeLayer("map", "second"));

		store.dispatch(setData("featureSources", "pois", collection("a")));

		expect(fit).toHaveBeenCalledTimes(1);
		expect(source.getFeatures()).toHaveLength(1);
	});

	it("tears down the source of a layer that is replaced by a new layer object", () => {
		const {store, map, fit, source: oldSource} = setup();

		// `declutter` is a constructor-only option: changing it recreates the layer
		store.dispatch(
			set(["map", "layers", "animated", "options", "declutter"], true),
		);
		const newSource = findOlLayer(map, "animated").getSource();
		expect(newSource).not.toBe(oldSource);
		fit.mockClear();

		store.dispatch(setData("featureSources", "pois", collection("a")));

		expect(fit).toHaveBeenCalledTimes(1);
		expect((newSource as VectorFeatureSource).getFeatures()).toHaveLength(
			1,
		);
		expect(oldSource.getFeatures()).toHaveLength(0);
	});

	it("disposes the detached source when only a source constructor option changes", () => {
		const {store, map, fit, source: oldSource} = setup();
		const layer = findOlLayer(map, "animated");
		store.dispatch(setData("featureSources", "pois", collection("before")));
		expect(oldSource.getFeatureById("before")).toBeTruthy();

		store.dispatch(
			set(
				[
					"map",
					"layers",
					"animated",
					"options",
					"source",
					"options",
					"canCluster",
				],
				true,
			),
		);
		expect(findOlLayer(map, "animated")).toBe(layer);
		const currentSource = layer.getSource();
		if (!(currentSource instanceof VectorFeatureSource)) {
			throw new Error("Expected a replacement vector source");
		}
		expect(currentSource).not.toBe(oldSource);
		const retiredRevision = oldSource.getRevision();
		fit.mockClear();

		store.dispatch(setData("featureSources", "pois", collection("after")));

		expect(oldSource.getRevision()).toBe(retiredRevision);
		expect(oldSource.getFeatures()).toEqual([]);
		expect(
			currentSource.getFeatures().map((feature) => feature.getId()),
		).toEqual(["after"]);
		expect(fit).toHaveBeenCalledTimes(1);
	});

	it("can be torn down more than once", () => {
		const {source} = setup();

		expect(() => {
			source.dispose();
			source.dispose();
		}).not.toThrow();
	});
});

describe("disposing controller-owned layers", () => {
	it("constructs and disposes exactly one layer and overlay per replacement", () => {
		const setMap = vi.spyOn(VectorLayer.prototype, "setMap");
		const dispose = vi.spyOn(VectorLayer.prototype, "dispose");
		try {
			const {store, map} = setup();
			const layer = findOlLayer(map, "animated");
			const group = map
				.getLayers()
				.getArray()
				.find(
					(candidate): candidate is LayerGroup =>
						candidate instanceof LayerGroup &&
						candidate.getLayers().getArray().includes(layer),
				);
			const overlay = setMap.mock.contexts.find(
				(candidate) =>
					candidate instanceof VectorLayer &&
					getIdForLayer(candidate) === "animated",
			);
			if (!group || !overlay) {
				throw new Error("Expected a group and overlay for the layer");
			}
			const onAdd = vi.fn();
			group.getLayers().on("add", onAdd);
			setMap.mockClear();
			dispose.mockClear();

			store.dispatch(
				set(
					["map", "layers", "animated", "options", "declutter"],
					true,
				),
			);

			expect(findOlLayer(map, "animated")).not.toBe(layer);
			expect(onAdd).toHaveBeenCalledTimes(1);
			expect(
				setMap.mock.calls.filter(([target]) => target === map),
			).toHaveLength(1);
			expect(dispose.mock.contexts).toHaveLength(2);
			expect(dispose.mock.contexts).toEqual(
				expect.arrayContaining([layer, overlay]),
			);
		} finally {
			setMap.mockRestore();
			dispose.mockRestore();
		}
	});

	it.each(["removal", "replacement"])(
		"disposes a Mapbox vector layer on %s",
		(operation) => {
			di.injectDefinitions([MapboxVectorLayer]);
			const {store, map} = createHighlightTestMap();
			store.dispatch(
				set(["map", "layers", "tiles"], {
					type: "MapboxVectorLayer",
					options: {visible: false, styleUrl: "/original.json"},
				}),
			);
			const layer = map
				.getAllLayers()
				.find((layer) => getIdForLayer(layer) === "tiles");
			if (!(layer instanceof LazyMapboxVectorLayer)) {
				throw new Error("Expected a Mapbox vector layer");
			}
			expect(layer.getSource()).not.toBeNull();

			if (operation === "removal") {
				store.dispatch(removeLayer("map", "tiles"));
			} else {
				store.dispatch(
					set(
						["map", "layers", "tiles", "options", "styleUrl"],
						"/replacement.json",
					),
				);
			}

			expect(map.getAllLayers()).not.toContain(layer);
			expect(layer.getSource()).toBeNull();
		},
	);
});

describe("selection overlays through layer changes", () => {
	function captureOverlays() {
		const setMap = vi.spyOn(VectorLayer.prototype, "setMap");
		return {
			restore: () => setMap.mockRestore(),
			featureIds(id: string) {
				const overlay = setMap.mock.contexts.findLast(
					(layer): layer is VectorLayer =>
						layer instanceof VectorLayer &&
						getIdForLayer(layer) === id,
				);
				const source = overlay?.getSource();
				if (!(source instanceof VectorSource)) {
					throw new Error("Expected a selection overlay");
				}
				return source.getFeatures().map((feature: unknown) => {
					if (!(feature instanceof Feature)) {
						throw new Error("Expected an overlay feature");
					}
					return feature.getId();
				});
			},
		};
	}

	it.each(["source", "layer"] as const)(
		"keeps the active highlight on %s replacement",
		(operation) => {
			const overlays = captureOverlays();
			try {
				const {store, map} = setup();
				const layer = findOlLayer(map, "animated");
				const source = layer.getSource();
				store.dispatch(
					setData("featureSources", "pois", collection("a")),
				);
				store.dispatch(
					selectExclusively("featureSelections", "highlight", "a"),
				);
				expect(overlays.featureIds("animated")).toEqual(["a"]);

				const option =
					operation === "source"
						? ["source", "options", "canCluster"]
						: ["declutter"];
				store.dispatch(
					set(
						["map", "layers", "animated", "options", ...option],
						true,
					),
				);

				const currentLayer = findOlLayer(map, "animated");
				expect(currentLayer === layer).toBe(operation === "source");
				expect(currentLayer.getSource()).not.toBe(source);
				expect(overlays.featureIds("animated")).toEqual(["a"]);
			} finally {
				overlays.restore();
			}
		},
	);

	it("uses the current selection after the last layer is removed and re-added", () => {
		const overlays = captureOverlays();
		try {
			const {store, map} = createHighlightTestMap();
			store.dispatch(
				setData("featureSources", "pois", collection("a", "b")),
			);
			store.dispatch(
				selectExclusively("featureSelections", "highlight", "a"),
			);
			expect(overlays.featureIds("pois")).toEqual(["a"]);

			store.dispatch(removeLayer("map", "pois"));
			store.dispatch(
				selectExclusively("featureSelections", "highlight", "b"),
			);
			store.dispatch(
				set(
					["map", "layers", "pois"],
					animatingLayer({canAnimate: false}),
				),
			);
			const current = findOlLayer(map, "pois").getSource();
			if (!(current instanceof VectorFeatureSource)) {
				throw new Error("Expected a replacement vector source");
			}
			// A stale connector highlights the wrong feature even after refresh.
			current.refresh();
			expect(overlays.featureIds("pois")).toEqual(["b"]);
		} finally {
			overlays.restore();
		}
	});
});

describe("connecting a source to an existing selection", () => {
	const CONFIGS = {
		"fitFeaturesInViewSelections: []": {fitFeaturesInViewSelections: []},
		"fitAllFeaturesInView: true": {fitAllFeaturesInView: true},
	} satisfies Record<string, Record<string, unknown>>;

	type Operation = "add" | "layer" | "source";

	function fittedIds(fit: ReturnType<typeof setup>["fit"]) {
		return fit.mock.calls.map(([features]) =>
			features.map((feature) => feature.getId()),
		);
	}

	function run(config: Record<string, unknown>, operation: Operation) {
		const context = createHighlightTestMap();
		const {store, map, mapController} = context;
		store.dispatch(
			set(["map", "layers", "pois", "options", "visible"], false),
		);
		store.dispatch(setData("featureSources", "pois", collection("a", "b")));
		const fit = vi.spyOn(mapController, "fitMapViewToFeatures");

		if (operation !== "add") {
			store.dispatch(
				set(["map", "layers", "animated"], animatingLayer(config)),
			);
		}
		// "select" is part of the default fit selections of the animator.
		store.dispatch(selectExclusively("featureSelections", "select", "a"));
		const previousSource = map
			.getAllLayers()
			.find((layer) => getIdForLayer(layer) === "animated")
			?.getSource();
		fit.mockClear();

		if (operation === "add") {
			store.dispatch(
				set(["map", "layers", "animated"], animatingLayer(config)),
			);
		} else {
			const option =
				operation === "source"
					? ["source", "options", "canCluster"]
					: ["declutter"];
			store.dispatch(
				set(["map", "layers", "animated", "options", ...option], true),
			);
		}

		const source = findOlLayer(map, "animated").getSource();
		if (!(source instanceof VectorFeatureSource)) {
			throw new Error("Expected a VectorFeatureSource");
		}
		expect(source).not.toBe(previousSource);
		return {fit, source};
	}

	describe.each(["add", "layer", "source"] as const)("on %s", (operation) => {
		it("restores the selection state on the new source", () => {
			const {source} = run(
				CONFIGS["fitFeaturesInViewSelections: []"],
				operation,
			);

			expect(source.getFeatureById("a")?.get("state")).toBe("select");
			expect(source.getFeatureById("b")?.get("state")).toBe(undefined);
		});

		it("does not fit the selected feature with fitFeaturesInViewSelections: []", () => {
			const {fit} = run(
				CONFIGS["fitFeaturesInViewSelections: []"],
				operation,
			);

			expect(fit).not.toHaveBeenCalled();
		});

		it("only fits all features with fitAllFeaturesInView: true", () => {
			const {fit} = run(CONFIGS["fitAllFeaturesInView: true"], operation);

			// The new source receives the existing data as new features.
			expect(fittedIds(fit)).toEqual([["a", "b"]]);
		});
	});
});

describe("controller-owned layer groups", () => {
	it("prunes empty groups while retaining siblings and group order", () => {
		const {store, map} = setup();
		const hostGroup = new LayerGroup();
		map.addLayer(hostGroup);
		const groups = map.getLayers();
		const initialCount = groups.getLength();

		const addGroupedLayer = (id: string, group: string) => {
			store.dispatch(
				set(["map", "layers", id], {...animatingLayer(), group}),
			);
		};
		addGroupedLayer("first", "temporary");
		addGroupedLayer("second", "temporary");
		addGroupedLayer("tail", "tail-group");

		const group = groups
			.getArray()
			.find(
				(candidate): candidate is LayerGroup =>
					candidate instanceof LayerGroup &&
					getIdForLayer(candidate) === "temporary",
			);
		if (!group) {
			throw new Error("Expected a temporary layer group");
		}
		const order = groups.getArray().slice();
		const second = findOlLayer(map, "second");
		expect(group.getLayers().getArray()).toContain(second);

		store.dispatch(removeLayer("map", "first"));
		expect(group.getLayers().getArray()).toEqual([second]);
		expect(groups.getArray()).toEqual(order);

		store.dispatch(
			set(["map", "layers", "second", "options", "declutter"], true),
		);
		expect(group.getLayers().getArray()).toEqual([
			findOlLayer(map, "second"),
		]);
		expect(groups.getArray()).toEqual(order);

		store.dispatch(removeLayer("map", "second"));
		expect(groups.getArray()).toEqual(
			order.filter((candidate) => candidate !== group),
		);
		expect(groups.getArray()).toContain(hostGroup);

		addGroupedLayer("second", "temporary");
		const recreated = groups.item(groups.getLength() - 1);
		expect(getIdForLayer(recreated)).toBe("temporary");
		expect(recreated).not.toBe(group);
		expect(map.getAllLayers()).toContain(findOlLayer(map, "second"));

		store.dispatch(removeLayer("map", "second"));
		store.dispatch(removeLayer("map", "tail"));
		expect(groups.getLength()).toBe(initialCount);
	});
});
