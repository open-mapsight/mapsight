import GeoJSON from "ol/format/GeoJSON";
import type Point from "ol/geom/Point";
import {fromLonLat, transform} from "ol/proj";

import {describe, expect, it, vi} from "vitest";

import {DEFAULT_CORE_PROPERTY_KEYS} from "@mapsight/lib-ol/feature/defaultCorePropertyKeys";

import type {EnhancedStore, State} from "@/types";

import SharedReadonlyVectorFeatureSource from "./SharedReadonlyVectorFeatureSource";

const placeFeature = {
	id: "place-1",
	type: "Feature",
	geometry: {type: "Point", coordinates: [10.5, 52.2]},
	properties: {
		name: "Parkhaus Eiermarkt",
		markerCaption: "207",
	} as {name: string; markerCaption: string; myHostKey?: string},
};

function createStore(initial: State) {
	let state = initial;
	const listeners = new Set<() => void>();

	return {
		getState: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		setState(next: State) {
			state = next;
			for (const listener of listeners) {
				listener();
			}
		},
	};
}

function sourceState(
	features: (typeof placeFeature)[],
	extras?: {buildTimestamp?: string; crs?: unknown},
): State {
	return {
		featureSources: {
			parking: {
				type: "xhr-json",
				url: "/parking.geojson",
				filters: [],
				data: {
					type: "FeatureCollection",
					...(extras?.buildTimestamp
						? {buildTimestamp: extras.buildTimestamp}
						: {}),
					...(extras && "crs" in extras ? {crs: extras.crs} : {}),
					features,
				},
				lastUpdate: 1,
				lastActionType: "LOAD",
				isLoading: false,
			},
		},
		map: {},
	};
}

describe("SharedReadonlyVectorFeatureSource", () => {
	it("shows the other features when some cannot be read, and reports it once", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const typo = {
			...placeFeature,
			id: "typo",
			geometry: {type: "Piont", coordinates: [10.5, 52.2]},
		};
		const brokenLine = {
			...placeFeature,
			id: "broken-line",
			geometry: {type: "LineString", coordinates: null},
		} as unknown as typeof placeFeature;
		const features = [
			placeFeature,
			typo,
			brokenLine,
			{...placeFeature, id: "place-2"},
		];
		const store = createStore(sourceState(features));
		const onUpdate = vi.fn();
		const {instance} = SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			new GeoJSON(),
			undefined,
			undefined,
			onUpdate,
		);

		expect(instance.getFeatures().map((f) => f.getId())).toEqual([
			"place-1",
			"place-2",
		]);
		expect(onUpdate).toHaveBeenCalled();

		// A refresh with a change in another feature does not report again.
		store.setState(
			sourceState([
				{...placeFeature, properties: {name: "P", markerCaption: "1"}},
				...features.slice(1),
			]),
		);
		expect(instance.getFeatures()).toHaveLength(2);
		expect(warn.mock.calls.map(([message]) => message as string)).toEqual([
			"[mapsight] featureSources.parking: left out 2 of 4 features that the map cannot read (typo, broken-line). Check their geometry.",
		]);
		warn.mockRestore();
	});

	it("notifies the subscriber when the store already has feature data", () => {
		const format = new GeoJSON();
		const store = createStore(sourceState([placeFeature]));
		const onUpdate = vi.fn();

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			onUpdate,
		);

		expect(onUpdate).toHaveBeenCalled();
	});

	it("notifies a late subscriber of already-loaded features", () => {
		const format = new GeoJSON();
		const store = createStore(sourceState([placeFeature]));
		const first = vi.fn();
		const late = vi.fn();

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			first,
		);
		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			late,
		);

		expect(late).toHaveBeenCalled();
	});

	it("notifies again after unsubscribe when store data is unchanged", () => {
		const format = new GeoJSON();
		const store = createStore(sourceState([placeFeature]));
		const first = vi.fn();
		const again = vi.fn();

		const {unsubscribe} = SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			first,
		);
		unsubscribe();

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			again,
		);

		expect(again).toHaveBeenCalled();
	});

	it("keeps sharing until the last subscription is released", () => {
		const format = new GeoJSON();
		const store = createStore(sourceState([placeFeature]));
		const onUpdate = vi.fn();
		const subscribe = () =>
			SharedReadonlyVectorFeatureSource.subscribe(
				store as unknown as EnhancedStore,
				"featureSources",
				"parking",
				"map",
				format,
				undefined,
				undefined,
				onUpdate,
			);

		const first = subscribe();
		const second = subscribe();
		expect(second.instance).toBe(first.instance);
		first.unsubscribe();
		const third = subscribe();
		expect(third.instance).toBe(second.instance);

		const [oldFeature] = first.instance.getFeatures();
		if (!oldFeature) {
			throw new Error("Expected a shared feature");
		}
		second.unsubscribe();
		third.unsubscribe();
		const retiredRevision = first.instance.getRevision();
		oldFeature.changed();
		expect(first.instance.getRevision()).toBe(retiredRevision);

		const replacement = subscribe();
		expect(replacement.instance).not.toBe(first.instance);

		first.unsubscribe();
		const sibling = subscribe();
		expect(sibling.instance).toBe(replacement.instance);
		sibling.unsubscribe();
		replacement.unsubscribe();
	});

	it("skips readFeatures when only collection metadata changed", () => {
		const format = new GeoJSON();
		const readFeatures = vi.spyOn(format, "readFeatures");
		const store = createStore(
			sourceState([placeFeature], {buildTimestamp: "t1"}),
		);
		const onUpdate = vi.fn();

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			onUpdate,
		);

		expect(readFeatures).toHaveBeenCalledTimes(1);

		store.setState(sourceState([placeFeature], {buildTimestamp: "t2"}));

		expect(readFeatures).toHaveBeenCalledTimes(1);
		expect(onUpdate).toHaveBeenCalledTimes(1);
	});

	it("reads again when the collection crs changes", () => {
		const format = new GeoJSON();
		const readFeatures = vi.spyOn(format, "readFeatures");
		const store = createStore(
			sourceState([placeFeature], {
				crs: {type: "name", properties: {name: "EPSG:4326"}},
			}),
		);

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			vi.fn(),
		);

		expect(readFeatures).toHaveBeenCalledTimes(1);

		store.setState(
			sourceState([placeFeature], {
				crs: {type: "name", properties: {name: "EPSG:25832"}},
			}),
		);

		expect(readFeatures).toHaveBeenCalledTimes(2);
	});

	it.each([
		[
			"the configured source projection without a crs",
			"EPSG:3857",
			undefined,
			"EPSG:3857",
		],
		[
			"EPSG:4326 without a crs or configured projection",
			undefined,
			undefined,
			"EPSG:4326",
		],
		[
			"a named crs over the configured projection",
			"EPSG:3857",
			"EPSG:4326",
			"EPSG:4326",
		],
	] as const)(
		"reads coordinates in %s",
		(_label, external, crsName, dataProjection) => {
			const coordinates = transform(
				[10.5, 52.2],
				"EPSG:4326",
				dataProjection,
			);
			const store = createStore(
				sourceState(
					[
						{
							...placeFeature,
							geometry: {
								type: "Point",
								coordinates: [...coordinates],
							},
						},
					],
					crsName
						? {crs: {type: "name", properties: {name: crsName}}}
						: undefined,
				),
			);
			const {instance} = SharedReadonlyVectorFeatureSource.subscribe(
				store as unknown as EnhancedStore,
				"featureSources",
				"parking",
				"map",
				new GeoJSON(),
				"EPSG:3857",
				external,
				vi.fn(),
			);
			const point = instance.getFeatures()[0]!.getGeometry() as Point;
			const expected = fromLonLat([10.5, 52.2]);
			expect(point.getCoordinates()[0]).toBeCloseTo(expected[0]!, 4);
			expect(point.getCoordinates()[1]).toBeCloseTo(expected[1]!, 4);
		},
	);

	it("reads again when a feature actually changes", () => {
		const format = new GeoJSON();
		const readFeatures = vi.spyOn(format, "readFeatures");
		const store = createStore(
			sourceState([placeFeature], {buildTimestamp: "t1"}),
		);
		const onUpdate = vi.fn();

		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			onUpdate,
		);

		store.setState(
			sourceState(
				[
					{
						...placeFeature,
						properties: {
							...placeFeature.properties,
							markerCaption: "208",
						},
					},
				],
				{buildTimestamp: "t2"},
			),
		);

		expect(readFeatures).toHaveBeenCalledTimes(2);
		expect(onUpdate).toHaveBeenCalledTimes(2);
	});

	it("reconciles a newly allowlisted host key from the last collection", () => {
		const hosted = {
			...placeFeature,
			properties: {
				...placeFeature.properties,
				myHostKey: "before",
			},
		};
		const format = new GeoJSON();
		const store = createStore(sourceState([hosted]));
		const onUpdate = vi.fn();

		const {instance} = SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			format,
			undefined,
			undefined,
			onUpdate,
		);

		store.setState(
			sourceState([
				{
					...hosted,
					properties: {
						...hosted.properties,
						myHostKey: "after",
					},
				},
			]),
		);

		const feature = instance.getFeatureById("place-1");
		expect(feature?.get("myHostKey")).toBe("before");

		instance.setCorePropertyKeys(
			new Set([...DEFAULT_CORE_PROPERTY_KEYS, "myHostKey"]),
		);

		expect(feature?.get("myHostKey")).toBe("after");
		expect(onUpdate).toHaveBeenCalledTimes(3);
	});

	it("does no work on dispatches that do not touch its feature source", () => {
		// A fingerprinted source (featuresKey set by the reducer), as after any load.
		const featureSources = {
			parking: {
				type: "xhr-json",
				url: "/parking.geojson",
				filters: [],
				featuresKey: "precomputed",
				data: {type: "FeatureCollection", features: [placeFeature]},
				lastUpdate: 1,
				lastActionType: "LOAD",
				isLoading: false,
			},
		};
		const store = createStore({featureSources, map: {zoom: 12}});
		const {instance} = SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			new GeoJSON(),
			undefined,
			undefined,
			vi.fn(),
		);
		const apply = vi.spyOn(
			instance as unknown as {_applyFeatureSourceData: () => void},
			"_applyFeatureSourceData",
		);

		// e.g. view updates while panning: the feature source state object is unchanged.
		for (let zoom = 13; zoom < 23; zoom++) {
			store.setState({featureSources, map: {zoom}});
		}

		expect(apply).not.toHaveBeenCalled();
	});

	it("does not serialise the features again when only collection metadata changed", () => {
		let featureReads = 0;
		const features = new Proxy([placeFeature], {
			get(target, property, receiver) {
				if (typeof property === "string" && /^\d+$/.test(property)) {
					featureReads++;
				}
				return Reflect.get(target, property, receiver) as unknown;
			},
		});
		const state = (buildTimestamp: string): State => ({
			featureSources: {
				parking: {
					type: "xhr-json",
					url: "/parking.geojson",
					filters: [],
					featuresKey: "same-features",
					data: {type: "FeatureCollection", buildTimestamp, features},
					lastUpdate: 1,
					lastActionType: "LOAD",
					isLoading: false,
				},
			},
			map: {},
		});
		const store = createStore(state("t1"));
		SharedReadonlyVectorFeatureSource.subscribe(
			store as unknown as EnhancedStore,
			"featureSources",
			"parking",
			"map",
			new GeoJSON(),
			undefined,
			undefined,
			vi.fn(),
		);
		featureReads = 0;

		store.setState(state("t2"));

		expect(featureReads).toBe(0);
	});
});
