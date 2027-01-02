import type OlFeature from "ol/Feature";
import {get as getProjection} from "ol/proj";

import {describe, expect, it, vi} from "vitest";

import {set} from "@/lib/base/actions";
import {setData} from "@/lib/feature-sources/actions";
import {getIdForLayer} from "@/lib/map/lib/tagLayer";
import {createHighlightTestMap} from "@/test/create-highlight-test-map";
import type {Feature} from "@/types";

import VectorFeatureSource from "./VectorFeatureSource";

const FAR = 100;
const NEAR = 1;

const ids = Array.from({length: 12}, (_, i) => `p${i}`);

/** At FAR, p0 to p3 and p4 to p7 are clusters; the others are on their own. */
const features = ids.map(
	(id, i): Feature =>
		({
			id,
			type: "Feature",
			properties: {},
			geometry: {
				type: "Point",
				coordinates: [
					i * 60 + (i < 8 ? Math.floor(i / 4) : i) * 1e5 + 100,
					100,
				],
			},
		}) as unknown as Feature,
);

function createRandom(seed: number) {
	return (max: number) => {
		seed = (seed * 16807) % 2147483647;
		return seed % max;
	};
}

function setup(sourceOptions: Record<string, unknown> = {}) {
	const {store, map, mapController} = createHighlightTestMap();
	mapController.unmount(); // no canvas rendering in Node
	store.dispatch(
		set(["map", "layers", "places"], {
			type: "VectorLayer",
			options: {
				selections: {mouseover: "highlight"},
				source: {
					type: "VectorFeatureSource",
					options: {
						featureSourceId: "pois",
						featureSourcesControllerName: "featureSources",
						featureSelectionsControllerName: "featureSelections",
						projection: "EPSG:3857",
						...sourceOptions,
					},
				},
			},
		}),
	);
	const layer = map
		.getAllLayers()
		.find((candidate) => getIdForLayer(candidate) === "places");
	const source = layer?.getSource();
	if (!(source instanceof VectorFeatureSource)) {
		throw new Error("Expected a VectorFeatureSource");
	}
	store.dispatch(
		setData("featureSources", "pois", {
			type: "FeatureCollection",
			features,
		}),
	);
	const zoomTo = (resolution: number) =>
		source.loadFeatures(
			[-1e7, -1e7, 1e7, 1e7],
			resolution,
			getProjection("EPSG:3857")!,
		);
	zoomTo(FAR);

	const overlay = (
		mapController as unknown as {
			_overlays: Record<
				string,
				{getSource(): {getFeatures(): OlFeature[]}}
			>;
		}
	)._overlays.places!;

	return {
		source,
		zoomTo,
		select: (selection: string, selected: string[]) =>
			store.dispatch(
				set(["featureSelections", selection], {features: selected}),
			),
		/** Everything a selection changes. */
		look: () => ({
			states: source
				.getFeatures()
				.map((feature) => [
					feature.getId(),
					feature.get("state") as unknown,
					feature.get("previousState") as unknown,
				])
				.sort(),
			overlay: overlay
				.getSource()
				.getFeatures()
				.map((feature) => feature.getId())
				.sort(),
		}),
	};
}

const CLUSTERED = {
	clusterFeatures: true,
	clusterFeaturesOptions: {fitInViewSelections: []},
};

describe("a changed selection", () => {
	it.each([
		["plain", {}, 12],
		["clustered", CLUSTERED, 6],
		["filtered", {featureSelections: ["select"]}, 0],
	])(
		"looks like a full refresh on a %s source",
		(_, sourceOptions, initialCount) => {
			const actual = setup(sourceOptions);
			const expected = setup(sourceOptions);
			expect(actual.source.getFeatures()).toHaveLength(initialCount);

			const random = createRandom(7);
			for (let step = 0; step < 300; step++) {
				const selection = ["highlight", "select"][random(2)]!;
				const selected = ids.filter(() => random(8) === 0);
				const resolution = random(10)
					? undefined
					: [FAR, NEAR][step % 2]!;
				for (const map of [actual, expected]) {
					if (resolution) map.zoomTo(resolution);
					map.select(selection, selected);
				}
				expected.source.refresh();
				expect(actual.look()).toEqual(expected.look());
			}
		},
	);

	it("does not read all features again", () => {
		const map = setup();
		const refresh = vi.spyOn(map.source, "refresh");
		map.select("highlight", ["p1"]);

		expect(map.source.getFeatureById("p1")!.get("state")).toBe("highlight");
		expect(refresh).not.toHaveBeenCalled();
	});

	it("invalidates cross-layer styles without rebuilding the source", () => {
		const map = setup();
		const refresh = vi.spyOn(map.source, "refresh");
		const onChange = vi.fn();
		map.source.on("change", onChange);

		map.select("highlight", ["elsewhere"]);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(refresh).not.toHaveBeenCalled();
		onChange.mockClear();
		map.select("highlight", ["p1"]);
		expect(onChange).toHaveBeenCalled();
	});

	it("applies options that decide which features are shown", () => {
		const map = setup();
		const count = () => map.source.getFeatures().length;
		map.source.setClusterFeatures(true);
		map.select("highlight", ["p1"]);
		expect(count()).toBe(6);

		map.source.setClusterFeaturesOptions({distance: 0.1});
		map.select("highlight", ["p9"]);
		expect(count()).toBe(12);

		map.source.setFeatureSelections(["highlight"]);
		map.select("highlight", ["p2"]);
		expect(count()).toBe(1);

		map.source.setFeatureSelections([]);
		map.select("highlight", ["p3"]);
		expect(count()).toBe(12);
	});

	it("refreshes when selecting a clustered member triggers fitInViewSelections", () => {
		const map = setup();
		map.source.setClusterFeatures(true);
		map.source.setClusterFeaturesOptions({
			fitInViewSelections: ["select"],
		});
		map.source.refresh();
		const refresh = vi.spyOn(map.source, "refresh");

		map.select("select", ["p1"]);

		expect(refresh).toHaveBeenCalledTimes(1);
	});
});
