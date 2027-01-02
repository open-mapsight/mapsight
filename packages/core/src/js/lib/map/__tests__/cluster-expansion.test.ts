import type OlFeature from "ol/Feature";
import {easeOut} from "ol/easing";
import type Point from "ol/geom/Point";
import type Polygon from "ol/geom/Polygon";
import {get as getProjection} from "ol/proj";

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {set} from "@/lib/base/actions";
import {selectExclusively} from "@/lib/feature-selections/actions";
import {setData} from "@/lib/feature-sources/actions";
import VectorFeatureSource from "@/lib/map/lib/VectorFeatureSource/VectorFeatureSource";
import {getIdForLayer} from "@/lib/map/lib/tagLayer";
import {createHighlightTestMap} from "@/test/create-highlight-test-map";

const EXTENT = [-1000, -1000, 1000, 1000];
const FAR = 10;
const NEAR = 1;

/** `a` to `c` are one cluster at FAR; `other` always stays on its own. */
const places = {
	type: "FeatureCollection" as const,
	features: Object.entries({
		a: [100, 100],
		b: [160, 100],
		c: [100, 190],
		other: [600, 100],
	}).map(([id, coordinates]) => ({
		id,
		type: "Feature" as const,
		properties: {},
		geometry: {
			type: "Point" as const,
			coordinates: coordinates as [number, number],
		},
	})),
};

let now = 0;
let frames = new Map<number, () => void>();
let frameId = 0;

function advance(ms: number) {
	now += ms;
	const callbacks = frames;
	frames = new Map();
	for (const callback of callbacks.values()) callback();
}

/** The map itself may still have asked for one more frame. */
function isIdle() {
	advance(0);
	return frames.size === 0;
}

function setMotionPreference(reduced: boolean) {
	vi.stubGlobal("window", {
		...window,
		matchMedia: () => ({matches: reduced}),
	});
}

function setup(clusterFeaturesOptions: Record<string, unknown>) {
	const {store, map, mapController, target} = createHighlightTestMap();
	const fit = vi
		.spyOn(mapController, "fitMapViewToFeatures")
		.mockImplementation(() => {});
	store.dispatch(
		set(["map", "layers", "clustered"], {
			type: "VectorLayer",
			options: {
				// loaded by hand below, so that the test controls the zoom
				visible: false,
				source: {
					type: "VectorFeatureSource",
					options: {
						featureSourceId: "pois",
						featureSourcesControllerName: "featureSources",
						featureSelectionsControllerName: "featureSelections",
						projection: "EPSG:3857",
						canAnimate: false,
						clusterFeatures: true,
						clusterFeaturesOptions,
					},
				},
			},
		}),
	);
	const source = map
		.getAllLayers()
		.find((layer) => getIdForLayer(layer) === "clustered")
		?.getSource();
	if (!(source instanceof VectorFeatureSource)) {
		throw new Error("Expected a VectorFeatureSource");
	}

	const zoomTo = (resolution: number) =>
		source.loadFeatures(EXTENT, resolution, getProjection("EPSG:3857")!);
	const select = (id: string) => {
		store.dispatch(selectExclusively("featureSelections", "select", id));
		zoomTo(resolution);
	};
	/** What the source itself does a moment after the cluster was selected. */
	const deselectCluster = () =>
		store.dispatch(set(["featureSelections", "select"], {features: []}));
	const highlight = (id: string) =>
		store.dispatch(selectExclusively("featureSelections", "highlight", id));
	let resolution = FAR;
	store.dispatch(setData("featureSources", "pois", places));
	zoomTo(FAR);

	return {
		source,
		select,
		deselectCluster,
		highlight,
		zoom(next: number) {
			resolution = next;
			zoomTo(next);
		},
		cluster: () =>
			source.getFeatures().find((feature) => feature.get("cluster")),
		position: (id: string) =>
			(source.getFeatureById(id) as OlFeature<Point> | null)
				?.getGeometry()
				?.getCoordinates(),
		/** Without a geometry it is invisible and waits for its removal. */
		area: () =>
			source
				.getFeatures()
				.find(
					(feature) =>
						feature.get("clusterExpansionArea") &&
						feature.getGeometry(),
				) as OlFeature<Polygon> | undefined,
		fit,
		target,
		view: map.getView(),
	};
}

beforeEach(() => {
	now = 0;
	frames = new Map();
	vi.spyOn(performance, "now").mockImplementation(() => now);
	vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
		frames.set(++frameId, callback);
		return frameId;
	});
	vi.stubGlobal("cancelAnimationFrame", (id: number) => {
		frames.delete(id);
	});
	setMotionPreference(false);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const SHOWN = {showExpansion: true};

function open(options: Record<string, unknown> = SHOWN) {
	const map = setup(options);
	map.select(String(map.cluster()!.getId()));
	return map;
}

describe("opening a cluster", () => {
	it("keeps the cluster until the view has zoomed in by default", () => {
		const map = open({});
		expect(map.cluster()).toBeDefined();
		expect(map.position("a")).toBeUndefined();
		expect(map.fit.mock.lastCall![1]).not.toHaveProperty("easing");

		map.zoom(NEAR);
		expect(map.cluster()).toBeUndefined();
		expect(map.position("a")).toEqual([100, 100]);
		expect(map.area()).toBeUndefined();
	});

	it("shows its features before the zoom, which pulls them apart", () => {
		const map = open();
		const expectOpened = () => {
			expect(map.cluster()).toBeUndefined();
			expect(map.position("a")).toEqual([100, 100]);
			expect(map.position("b")).toEqual([160, 100]);
			expect(map.position("c")).toEqual([100, 190]);
			expect(map.position("other")).toEqual([600, 100]);
		};
		expectOpened();
		map.zoom(NEAR);
		expectOpened();
	});

	it("shows smaller clusters and spread features as after the zoom", () => {
		const ids = (map: ReturnType<typeof setup>) =>
			map.source
				.getFeatures()
				.map((feature) => String(feature.getId() ?? feature.get("id")))
				.sort();
		// the zoom ends at a resolution of 4
		const fitInViewOptions = {
			duration: 300,
			skipIfInView: false,
			maxZoom: Math.log2(156543.03392804097 / 4),
		};

		const clustered = open({...SHOWN, fitInViewOptions});
		const opening = ids(clustered);
		expect(opening).toContain("cluster||a||b");
		expect(opening).toContain("c");
		clustered.deselectCluster();
		clustered.highlight("other");
		clustered.highlight("a");
		expect(
			clustered.source.getFeatureById("cluster||a||b")!.get("state"),
		).toBe("clusterHighlight");
		clustered.zoom(4);
		expect(ids(clustered)).toEqual(opening);

		const spread = setup({...SHOWN, fitInViewOptions});
		const id = String(spread.cluster()!.getId());
		spread.source.setClusterFeaturesOptions({
			spread: true,
			spreadDistance: 20,
		});
		spread.select(id);
		const spreading = ids(spread);
		expect(spreading).toContain("cluster-spread-line||a");
		const [x] = spread.position("a")!;
		spread.zoom(4);
		expect(ids(spread)).toEqual(spreading);
		expect(spread.position("a")![0]).toBeCloseTo(x!);
	});

	it("starts the zoom fast unless the host has set an easing", () => {
		expect(open().fit.mock.lastCall![1]).toMatchObject({easing: easeOut});

		const easing = (t: number) => t;
		const fitInViewOptions = {duration: 300, skipIfInView: false, easing};
		expect(
			open({...SHOWN, fitInViewOptions}).fit.mock.lastCall![1],
		).toMatchObject({easing});
	});

	it.each([
		["duration", {skipIfInView: false}],
		["certain zoom", {duration: 300}],
	])("waits for the zoom without a %s", (_, fitInViewOptions) => {
		const map = open({...SHOWN, fitInViewOptions});
		expect(map.cluster()).toBeDefined();
		expect(map.area()).toBeUndefined();

		map.zoom(NEAR);
		expect(map.position("b")).toEqual([160, 100]);
		expect(map.area()).toBeDefined();
	});

	it("restores the cluster if the zoom ends too early", () => {
		const map = open();
		map.zoom(FAR * 0.9);

		expect(map.cluster()!.get("clusterSize")).toBe(3);
		expect(map.position("b")).toBeUndefined();
		expect(map.area()).toBeUndefined();
	});
});

describe("the area of an opened cluster", () => {
	it("covers exactly the opened features and cannot be selected", () => {
		const map = open();
		map.zoom(NEAR);

		const area = map.area()!.getGeometry()!;
		for (const id of ["a", "b", "c"]) {
			expect(area.intersectsCoordinate(map.position(id)!)).toBe(true);
		}
		expect(area.intersectsCoordinate(map.position("other")!)).toBe(false);
		// 60 between `a` and `b`, plus padding for the icons
		const extent = area.getExtent();
		expect(extent[2]! - extent[0]!).toBeGreaterThan(60 + 40);
		expect(extent[2]! - extent[0]!).toBeLessThan(60 + 60);
		expect(map.area()!.get("selectable")).toBe(false);
	});

	it("is there during the zoom, fades after it and is gone", () => {
		const map = open();
		const opacity = () =>
			map.area()?.get("clusterExpansionOpacity") as number | undefined;
		advance(5000);
		expect(opacity()).toBe(1);

		map.zoom(NEAR);
		advance(400);
		expect(opacity()).toBe(1);
		advance(350);
		expect(opacity()).toBeGreaterThan(0);
		expect(opacity()).toBeLessThan(1);
		advance(300);
		expect(map.area()).toBeUndefined();
		expect(isIdle()).toBe(true);
	});

	it("fades as well on layers that update while the view animates", () => {
		const map = open();
		const animating = vi
			.spyOn(map.view, "getAnimating")
			.mockReturnValue(true);
		map.zoom(FAR / 2);
		advance(5000);
		expect(map.position("b")).toEqual([160, 100]);
		expect(map.area()).toBeDefined();

		map.zoom(map.view.getResolutionForZoom(20));
		animating.mockReturnValue(false);
		advance(2000);
		expect(map.area()).toBeUndefined();
	});

	it("appears after the zoom and stays with reduced motion", () => {
		setMotionPreference(true);
		const map = open();
		expect(map.cluster()).toBeDefined();

		map.zoom(NEAR);
		advance(5000);
		expect(map.position("b")).toEqual([160, 100]);
		expect(map.area()?.get("clusterExpansionOpacity")).toBe(1);
	});

	it("stays while the map has visible keyboard focus", () => {
		const map = setup(SHOWN);
		vi.spyOn(map.target, "matches").mockImplementation(
			(selector) => selector === ":focus-visible",
		);
		map.select(String(map.cluster()!.getId()));
		map.zoom(NEAR);
		advance(5000);

		expect(map.area()?.get("clusterExpansionOpacity")).toBe(1);
		expect(isIdle()).toBe(true);
	});
});

describe("ending the expansion", () => {
	function opened() {
		const map = open();
		map.zoom(NEAR);
		return map;
	}

	it("keeps the area while the user selects features of the cluster", () => {
		const map = opened();
		map.select("b");

		expect(map.area()).toBeDefined();
	});

	it("ends when the user selects another feature", () => {
		const map = opened();
		map.select("other");

		expect(map.area()).toBeUndefined();
	});

	it("ends when the user selects a feature of another layer", () => {
		const map = opened();
		map.select("elsewhere");

		expect(map.area()).toBeUndefined();
	});

	it("ends with the next zoom", () => {
		const map = opened();
		map.zoom(NEAR / 2);
		expect(map.area()).toBeUndefined();

		map.zoom(FAR);
		expect(map.cluster()!.get("clusterSize")).toBe(3);
	});
});
