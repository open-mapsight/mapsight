import Feature from "ol/Feature";
import GeometryCollection from "ol/geom/GeometryCollection";
import LineString from "ol/geom/LineString";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import CircleStyle from "ol/style/Circle";
import Fill from "ol/style/Fill";
import RegularShape from "ol/style/RegularShape";
import Stroke from "ol/style/Stroke";
import Style from "ol/style/Style";
import Text from "ol/style/Text";

import {afterEach, describe, expect, it, vi} from "vitest";

import type * as DeriveGeometriesModule from "../geometry/deriveGeometriesFromBase.ts";
import deriveGeometriesFromBase from "../geometry/deriveGeometriesFromBase.ts";
import createCachedStyleFunction from "./createCachedStyleFunction.ts";
import type {MapsightStyleFunctionEnv} from "./styleFunction.ts";

// Pass-through spy so tests can assert when derivation work is skipped.
vi.mock("../geometry/deriveGeometriesFromBase.ts", async (importOriginal) => {
	const actual = await importOriginal<typeof DeriveGeometriesModule>();
	return {...actual, default: vi.fn(actual.default)};
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.mocked(deriveGeometriesFromBase).mockClear();
});

describe("createCachedStyleFunction perf & safety", () => {
	function createPointStyleFunction(shareStyles?: boolean) {
		return createCachedStyleFunction({
			constructorsMap: {
				circle: CircleStyle,
				fill: Fill,
				style: Style,
			},
			allowedProps: ["kind"],
			...(shareStyles === undefined ? {} : {shareStyles}),
			declarationHashFunction: (_env, props, envHash, geometryType) =>
				[
					envHash,
					geometryType,
					typeof props.kind === "string" ? props.kind : "",
				].join("|"),
			declarationFunction: () => ({
				default: {
					zIndex: {value: 5},
					fill: {color: {value: "#abcdef"}},
					image: {type: {value: "circle"}},
					circle: {
						radius: {value: 6},
						fill: {color: {value: "#123456"}},
					},
				},
			}),
		});
	}

	const pointEnv: MapsightStyleFunctionEnv = {
		style: "features",
		zoom: 14,
		size: [1280, 720],
	};

	it("isolates returned styles per feature by default and binds the feature geometry", () => {
		const styleFunction = createPointStyleFunction();

		const featureA = new Feature({
			geometry: new Point([10, 20]),
			kind: "parking",
		});
		const featureB = new Feature({
			geometry: new Point([30, 40]),
			kind: "parking",
		});

		const stylesA = styleFunction(pointEnv, featureA) as Style[];
		expect(stylesA).toHaveLength(1);
		const styleA = stylesA[0]!;
		expect(styleA.getGeometry()).toBe(featureA.getGeometry());
		expect(styleA.getZIndex()).toBe(5);
		expect(styleA.getFill()?.getColor()).toBe("#abcdef");
		expect(styleA.getImage()?.getRotation()).toBe(0);

		// Mutate everything a consumer plausibly touches on feature A's style.
		styleA.getImage()!.setRotation(1.25);
		styleA.getFill()!.setColor("#ff0000");
		styleA.setZIndex(99);

		const stylesB = styleFunction(pointEnv, featureB) as Style[];
		expect(stylesB).toHaveLength(1);
		const styleB = stylesB[0]!;
		expect(styleB).not.toBe(styleA);
		expect(styleB.getImage()).not.toBe(styleA.getImage());
		expect(styleB.getFill()).not.toBe(styleA.getFill());
		expect(styleB.getGeometry()).toBe(featureB.getGeometry());
		expect(styleB.getImage()?.getRotation()).toBe(0);
		expect(styleB.getFill()?.getColor()).toBe("#abcdef");
		expect(styleB.getZIndex()).toBe(5);

		// Re-styling feature A also yields a fresh, unmutated style.
		const stylesA2 = styleFunction(pointEnv, featureA) as Style[];
		expect(stylesA2[0]).not.toBe(styleA);
		expect(stylesA2[0]!.getImage()?.getRotation()).toBe(0);
		expect(stylesA2[0]!.getFill()?.getColor()).toBe("#abcdef");
		expect(stylesA2[0]!.getZIndex()).toBe(5);
		expect(stylesA2[0]!.getGeometry()).toBe(featureA.getGeometry());
	});

	it("skips derivation work for plain geometries in the default mode", () => {
		const styleFunction = createPointStyleFunction(false);
		const cloneSpy = vi.spyOn(Style.prototype, "clone");
		const deriveSpy = vi.mocked(deriveGeometriesFromBase);

		const feature = new Feature({
			geometry: new Point([1, 2]),
			kind: "parking",
		});
		const styles = styleFunction(pointEnv, feature) as Style[];

		expect(styles).toHaveLength(1);
		expect(cloneSpy).toHaveBeenCalledTimes(1);
		expect(deriveSpy).not.toHaveBeenCalled();
	});

	it("returns shared cached styles without cloning for plain top-level geometries when shareStyles is enabled", () => {
		const styleFunction = createPointStyleFunction(true);
		const cloneSpy = vi.spyOn(Style.prototype, "clone");

		const featureA = new Feature({
			geometry: new Point([10, 20]),
			kind: "parking",
		});
		const featureB = new Feature({
			geometry: new Point([30, 40]),
			kind: "parking",
		});

		const stylesA = styleFunction(pointEnv, featureA) as Style[];
		const stylesB = styleFunction(pointEnv, featureB) as Style[];

		expect(stylesA).toHaveLength(1);
		expect(stylesB).toHaveLength(1);
		expect(stylesA[0]).toBe(stylesB[0]);
		expect(cloneSpy).not.toHaveBeenCalled();

		// Shared styles are unbound; OpenLayers resolves the default geometry per feature.
		expect(stylesA[0]!.getGeometry()).toBeNull();
		expect(stylesA[0]!.getGeometryFunction()(featureA)).toBe(
			featureA.getGeometry(),
		);
		expect(stylesB[0]!.getGeometryFunction()(featureB)).toBe(
			featureB.getGeometry(),
		);
	});

	it("still clones GeometryCollection children when shareStyles is enabled", () => {
		const styleFunction = createPointStyleFunction(true);
		const cloneSpy = vi.spyOn(Style.prototype, "clone");

		const pointA = new Point([1, 2]);
		const pointB = new Point([3, 4]);
		const feature = new Feature({
			geometry: new GeometryCollection([pointA, pointB]),
			kind: "parking",
		});
		const styles = styleFunction(pointEnv, feature) as Style[];

		expect(styles).toHaveLength(2);
		expect(cloneSpy).toHaveBeenCalledTimes(2);
		expect(styles[0]).not.toBe(styles[1]);
		expect(styles[0]!.getGeometry()).toBe(pointA);
		expect(styles[1]!.getGeometry()).toBe(pointB);
	});

	it("still clones derived geometries and rotation overrides when shareStyles is enabled", () => {
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				fill: Fill,
				regularShape: RegularShape,
				style: Style,
			},
			shareStyles: true,
			declarationHashFunction: (_env, _props, envHash, geometryType) =>
				[envHash, geometryType].join("|"),
			declarationFunction: () => ({
				default: {
					geometry: {value: "segmentStart"},
					image: {type: {value: "regularShape"}},
					regularShape: {
						points: {value: 3},
						radius: {value: 6},
						rotation: {value: 0.5},
						fill: {color: {value: "#f00"}},
					},
				},
			}),
		});
		const cloneSpy = vi.spyOn(Style.prototype, "clone");

		const line = new Feature(
			new LineString([
				[0, 0],
				[10, 0],
				[10, 10],
			]),
		);
		const firstPass = styleFunction({zoom: 15}, line) as Style[];
		const secondPass = styleFunction({zoom: 15}, line) as Style[];

		expect(firstPass).toHaveLength(2);
		expect(vi.mocked(deriveGeometriesFromBase)).toHaveBeenCalledTimes(2);
		expect(cloneSpy).toHaveBeenCalledTimes(4);
		expect(firstPass[0]).not.toBe(firstPass[1]);
		expect(firstPass[0]!.getGeometry()).toBeInstanceOf(Point);
		expect(firstPass[1]!.getGeometry()).toBeInstanceOf(Point);
		const rotations = firstPass.map((s) => s.getImage()?.getRotation());
		expect(rotations[0]).not.toBe(rotations[1]);
		expect(secondPass.map((s) => s.getImage()?.getRotation())).toEqual(
			rotations,
		);
	});

	it("clones and binds each child geometry inside a GeometryCollection without corrupting base styles", () => {
		const observedEnvHashes: string[] = [];
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				fill: Fill,
				style: Style,
				text: Text,
			},
			declarationHashFunction: (env, _props, envHash, geometryType) => {
				observedEnvHashes.push(envHash);
				return [
					envHash,
					geometryType,
					Number(env.geometryCollectionIndex),
					Number(env.geometryCollectionTypeIndex),
				].join("|");
			},
			declarationFunction: () => ({
				default: {
					fill: {color: {value: "#abc"}},
				},
			}),
		});

		const pointA = new Point([1, 2]);
		const pointB = new Point([3, 4]);
		const nestedPoly = new Polygon([
			[
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 0],
			],
		]);
		const feature = new Feature(
			new GeometryCollection([
				pointA,
				pointB,
				new GeometryCollection([nestedPoly]),
			]),
		);

		const env: MapsightStyleFunctionEnv = {style: "default", zoom: 12};
		const styles = styleFunction(env, feature) as Style[];

		expect(styles).toHaveLength(3);
		expect(styles[0]!.getGeometry()).toBe(pointA);
		expect(styles[1]!.getGeometry()).toBe(pointB);
		expect(styles[2]!.getGeometry()).toBe(nestedPoly);
		expect(styles[0]).not.toBe(styles[1]);

		// Child envHashes match JSON.stringify(childEnv) byte-for-byte.
		expect(observedEnvHashes).toEqual([
			JSON.stringify({
				...env,
				geometryCollectionIndex: 0,
				geometryCollectionTypeIndex: 0,
			}),
			JSON.stringify({
				...env,
				geometryCollectionIndex: 1,
				geometryCollectionTypeIndex: 1,
			}),
			JSON.stringify({
				...env,
				geometryCollectionIndex: 0,
				geometryCollectionTypeIndex: 0,
			}),
		]);
	});

	it("clones style and image rotation for derived geometries without mutating the cached base style", () => {
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				fill: Fill,
				regularShape: RegularShape,
				stroke: Stroke,
				style: Style,
			},
			declarationHashFunction: (_env, _props, envHash, geometryType) =>
				[envHash, geometryType].join("|"),
			declarationFunction: () => ({
				default: {
					geometry: {value: "segmentStart"},
					image: {type: {value: "regularShape"}},
					regularShape: {
						points: {value: 3},
						radius: {value: 6},
						rotation: {value: 0.5},
						fill: {color: {value: "#f00"}},
					},
				},
			}),
		});

		const line = new Feature(
			new LineString([
				[0, 0],
				[10, 0],
				[10, 10],
			]),
		);

		const firstPass = styleFunction({zoom: 15}, line) as Style[];
		const secondPass = styleFunction({zoom: 15}, line) as Style[];

		expect(firstPass).toHaveLength(2);
		expect(secondPass).toHaveLength(2);

		const firstRotations = firstPass.map((s) =>
			s.getImage()?.getRotation(),
		);
		const secondRotations = secondPass.map((s) =>
			s.getImage()?.getRotation(),
		);

		// Two perpendicular segments must have distinct rotations and must NOT drift across renders.
		expect(firstRotations[0]).not.toBe(firstRotations[1]);
		expect(secondRotations).toEqual(firstRotations);
		expect(firstPass[0]!.getGeometry()).toBeInstanceOf(Point);
		expect(firstPass[1]!.getGeometry()).toBeInstanceOf(Point);
	});

	it("reacts immediately to in-place env mutations and preserves native JSON.stringify semantics", () => {
		const seenEnvHashes: string[] = [];
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				fill: Fill,
				style: Style,
			},
			allowedProps: ["id"],
			declarationHashFunction: (env, _props, envHash, geometryType) => {
				seenEnvHashes.push(envHash);
				return [envHash, geometryType, String(Number(env.zoom))].join(
					"|",
				);
			},
			declarationFunction: (env) => ({
				default: {
					fill: {
						color: {
							value: env.extra
								? "#ffff00"
								: Number(env.zoom) >= 14
									? "#00ff00"
									: (
												env.size as number[] | undefined
										  )?.[0] === 900
										? "#0000ff"
										: "#ff0000",
						},
					},
				},
			}),
		});

		const features = Array.from(
			{length: 5},
			(_, idx) =>
				new Feature({
					geometry: new Point([idx, idx]),
					id: `f-${idx}`,
				}),
		);

		// Simulate OpenLayers passing a fresh env object with identical values per feature.
		for (const feature of features) {
			const styles = styleFunction(
				{style: "features", zoom: 12, size: [800, 600]},
				feature,
			) as Style[];
			expect(styles[0]!.getFill()?.getColor()).toBe("#ff0000");
		}

		// Now test in-place mutation of the exact same env object and its size array.
		const mutableEnv: MapsightStyleFunctionEnv = {
			style: "features",
			zoom: 12,
			size: [800, 600],
		};
		const s1 = styleFunction(mutableEnv, features[0]!) as Style[];
		expect(s1[0]!.getFill()?.getColor()).toBe("#ff0000");

		// Mutate primitive field in place
		mutableEnv.zoom = 14;
		const s2 = styleFunction(mutableEnv, features[0]!) as Style[];
		expect(s2[0]!.getFill()?.getColor()).toBe("#00ff00");

		// Mutate back and mutate array element in place
		mutableEnv.zoom = 12;
		(mutableEnv.size as number[])[0] = 900;
		const s3 = styleFunction(mutableEnv, features[0]!) as Style[];
		expect(s3[0]!.getFill()?.getColor()).toBe("#0000ff");

		// Add and delete keys in place
		mutableEnv.extra = true;
		const s4 = styleFunction(mutableEnv, features[0]!) as Style[];
		expect(s4[0]!.getFill()?.getColor()).toBe("#ffff00");
		expect(seenEnvHashes.at(-1)).toBe(JSON.stringify(mutableEnv));

		delete mutableEnv.extra;
		const s5 = styleFunction(mutableEnv, features[0]!) as Style[];
		expect(s5[0]!.getFill()?.getColor()).toBe("#0000ff");

		// Nested object mutation must never serve a stale hash
		const nested = {tier: 1};
		const nestedEnv: MapsightStyleFunctionEnv = {zoom: 12, nested};
		styleFunction(nestedEnv, features[0]!);
		expect(seenEnvHashes.at(-1)).toBe(JSON.stringify(nestedEnv));
		nested.tier = 2;
		styleFunction(nestedEnv, features[0]!);
		expect(seenEnvHashes.at(-1)).toBe(JSON.stringify(nestedEnv));
	});

	it("handles env with pre-existing geometryCollectionIndex or custom toJSON safely", () => {
		const observedEnvHashes: string[] = [];
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {fill: Fill, style: Style},
			declarationHashFunction: (_env, _props, envHash, geometryType) => {
				observedEnvHashes.push(envHash);
				return [envHash, geometryType].join("|");
			},
			declarationFunction: () => ({
				default: {fill: {color: {value: "#333"}}},
			}),
		});

		const feature = new Feature(
			new GeometryCollection([new Point([0, 0])]),
		);
		const envWithIndex: MapsightStyleFunctionEnv = {
			zoom: 10,
			geometryCollectionIndex: 99,
		};
		styleFunction(envWithIndex, feature);
		expect(observedEnvHashes[0]).toBe(
			JSON.stringify({
				zoom: 10,
				geometryCollectionIndex: 0,
				geometryCollectionTypeIndex: 0,
			}),
		);

		let counter = 1;
		const envWithToJson = {
			zoom: 10,
			toJSON() {
				return {custom: counter};
			},
		} as unknown as MapsightStyleFunctionEnv;

		const pointFeature = new Feature(new Point([0, 0]));
		styleFunction(envWithToJson, pointFeature);
		counter = 2;
		styleFunction(envWithToJson, pointFeature);
		expect(observedEnvHashes.slice(-2)).toEqual([
			'{"custom":1}',
			'{"custom":2}',
		]);
	});
	function createEnvRecordingStyleFunction({recordEnvJson = false} = {}) {
		const observed: Array<{envHash: string; envJson?: string}> = [];
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {fill: Fill, style: Style},
			declarationHashFunction: (env, _props, envHash, geometryType) => {
				observed.push(
					recordEnvJson
						? {envHash, envJson: JSON.stringify(env)}
						: {envHash},
				);
				return [envHash, geometryType].join("|");
			},
			declarationFunction: () => ({
				default: {fill: {color: {value: "#333"}}},
			}),
		});

		// Styles a fresh point feature with a unique prop so the level 1 cache
		// always misses and the env hash is observed on every call.
		let seq = 0;
		function hashOf(env: MapsightStyleFunctionEnv): string {
			seq += 1;
			const before = observed.length;
			styleFunction(env, new Feature({geometry: new Point([0, 0]), seq}));
			expect(observed).toHaveLength(before + 1);
			return observed.at(-1)!.envHash;
		}

		return {styleFunction, observed, hashOf};
	}

	it("never memoizes env snapshots containing accessor properties", () => {
		const {hashOf} = createEnvRecordingStyleFunction();

		let counter = 0;
		const getterEnv = {
			get zoom() {
				counter += 1;
				return counter;
			},
		} as unknown as MapsightStyleFunctionEnv;

		// The getter is evaluated exactly once, by JSON.stringify itself.
		expect(hashOf(getterEnv)).toBe('{"zoom":1}');
		expect(counter).toBe(1);

		// A plain env must not reuse a hash recorded for the accessor env.
		expect(hashOf({zoom: 1})).toBe('{"zoom":1}');
		expect(hashOf({zoom: 2})).toBe('{"zoom":2}');
		expect(hashOf({zoom: 2})).toBe('{"zoom":2}');

		// Accessor env after a memoized plain env with the same shape: the
		// snapshot must not be reused, and must stay valid for later plain envs.
		counter = 41;
		expect(hashOf(getterEnv)).toBe('{"zoom":42}');
		expect(counter).toBe(42);
		expect(hashOf({zoom: 2})).toBe('{"zoom":2}');
		expect(hashOf({zoom: 42})).toBe('{"zoom":42}');
		expect(hashOf(getterEnv)).toBe('{"zoom":43}');
		expect(hashOf({zoom: 42})).toBe('{"zoom":42}');
	});

	it("never memoizes env snapshots containing accessor array elements", () => {
		const {hashOf} = createEnvRecordingStyleFunction();

		let counter = 0;
		const size: number[] = [100, 0];
		Object.defineProperty(size, 1, {
			enumerable: true,
			get() {
				counter += 1;
				return counter;
			},
		});
		const getterEnv: MapsightStyleFunctionEnv = {zoom: 3, size};

		expect(hashOf(getterEnv)).toBe('{"zoom":3,"size":[100,1]}');
		expect(counter).toBe(1);
		expect(hashOf({zoom: 3, size: [100, 1]})).toBe(
			'{"zoom":3,"size":[100,1]}',
		);
		expect(hashOf({zoom: 3, size: [100, 2]})).toBe(
			'{"zoom":3,"size":[100,2]}',
		);

		// Plain env memoized first, then the accessor env with the same shape.
		expect(hashOf(getterEnv)).toBe('{"zoom":3,"size":[100,2]}');
		expect(counter).toBe(2);
		expect(hashOf({zoom: 3, size: [100, 1]})).toBe(
			'{"zoom":3,"size":[100,1]}',
		);
		expect(hashOf(getterEnv)).toBe('{"zoom":3,"size":[100,3]}');
		expect(hashOf({zoom: 3, size: [100, 2]})).toBe(
			'{"zoom":3,"size":[100,2]}',
		);
	});

	it("serializes GeometryCollection child envs with JSON.stringify parity when env has accessors", () => {
		const {styleFunction, observed} = createEnvRecordingStyleFunction({
			recordEnvJson: true,
		});
		const feature = new Feature(
			new GeometryCollection([
				new Point([0, 0]),
				new Point([1, 1]),
				new LineString([
					[0, 0],
					[1, 1],
				]),
			]),
		);

		let counter = 0;
		const getterEnv = {
			style: "default",
			get zoom() {
				counter += 1;
				return counter;
			},
		} as unknown as MapsightStyleFunctionEnv;

		const styles = styleFunction(getterEnv, feature) as Style[];
		expect(styles).toHaveLength(3);
		expect(observed).toHaveLength(3);
		for (const {envHash, envJson} of observed) {
			// The hash describes exactly the child env handed to the style.
			expect(envHash).toBe(envJson);
		}
		expect(
			observed.map(
				({envHash}) =>
					JSON.parse(envHash) as {
						zoom: number;
						geometryCollectionIndex: number;
						geometryCollectionTypeIndex: number;
					},
			),
		).toEqual([
			expect.objectContaining({
				zoom: 2,
				geometryCollectionIndex: 0,
				geometryCollectionTypeIndex: 0,
			}),
			expect.objectContaining({
				zoom: 3,
				geometryCollectionIndex: 1,
				geometryCollectionTypeIndex: 1,
			}),
			expect.objectContaining({
				zoom: 4,
				geometryCollectionIndex: 2,
				geometryCollectionTypeIndex: 0,
			}),
		]);

		// A plain env immediately following an accessor env must not inherit
		// a poisoned snapshot or stale collectionBaseEnvHash.
		observed.length = 0;
		const plainStyles = styleFunction(
			{style: "default", zoom: 1},
			feature,
		) as Style[];
		expect(plainStyles).toHaveLength(3);
		expect(observed).toHaveLength(3);
		for (const {envHash, envJson} of observed) {
			expect(envHash).toBe(envJson);
		}
		expect(
			observed.map(
				({envHash}) => (JSON.parse(envHash) as {zoom: number}).zoom,
			),
		).toEqual([1, 1, 1]);

		// Array-element accessors also bypass the suffix shortcut.
		observed.length = 0;
		let sizeReads = 0;
		const size: number[] = [0, 0];
		Object.defineProperty(size, 0, {
			enumerable: true,
			get() {
				sizeReads += 1;
				return sizeReads;
			},
		});
		styleFunction({zoom: 5, size}, feature);
		expect(observed).toHaveLength(3);
		for (const {envHash} of observed) {
			expect(Object.keys(JSON.parse(envHash) as object)).toEqual([
				"zoom",
				"size",
				"geometryCollectionIndex",
				"geometryCollectionTypeIndex",
			]);
		}
		// Each child env is serialized on its own; the top-level hash is not
		// reused by suffixing (which would freeze size[0] across children).
		const childSizes = observed.map(
			({envHash}) => (JSON.parse(envHash) as {size: number[]}).size[0],
		);
		expect(new Set(childSizes).size).toBe(childSizes.length);
	});

	it("bypasses snapshot caching for Proxy get traps and GeometryCollection suffixing for symbol getters", () => {
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				circle: CircleStyle,
				fill: Fill,
				style: Style,
			},
			allowedProps: [],
			declarationHashFunction: (_env, _props, envHash, geometryType) =>
				`${envHash}|${geometryType}`,
			declarationFunction: (env) => ({
				default: {
					image: {type: {value: "circle"}},
					circle: {
						radius: {value: 4},
						fill: {
							color: {
								value: env.zoom === 10 ? "blue" : "red",
							},
						},
					},
				},
			}),
		});

		const pointFeature = new Feature({
			geometry: new Point([0, 0]),
		});

		// Warm cache with plain {zoom: 1} -> red
		const plainStyles = styleFunction({zoom: 1}, pointFeature) as Style[];
		expect(
			(plainStyles[0]?.getImage() as CircleStyle)?.getFill()?.getColor(),
		).toBe("red");

		// Proxy overriding zoom to 10 over {zoom: 1} must NOT reuse the warmed zoom-1 style
		const proxyEnv: MapsightStyleFunctionEnv = new Proxy(
			{zoom: 1},
			{
				get(target, prop, receiver) {
					if (prop === "zoom") {
						return 10;
					}
					return Reflect.get(target, prop, receiver) as unknown;
				},
			},
		);
		const proxyStyles = styleFunction(proxyEnv, pointFeature) as Style[];
		expect(
			(proxyStyles[0]?.getImage() as CircleStyle)?.getFill()?.getColor(),
		).toBe("blue");

		// Enumerable symbol getter that mutates zoom during `{...env, ...}` spread
		// must bypass GeometryCollection suffixing.
		const gcStyleFn = createCachedStyleFunction({
			constructorsMap: {
				circle: CircleStyle,
				fill: Fill,
				style: Style,
			},
			allowedProps: [],
			declarationHashFunction: (_env, _props, envHash, geometryType) =>
				`${envHash}|${geometryType}`,
			declarationFunction: (env) => ({
				default: {
					image: {type: {value: "circle"}},
					circle: {
						radius: {value: 4},
						fill: {
							color: {
								value: env.zoom === 1 ? "red" : "green",
							},
						},
					},
				},
			}),
		});

		const gcFeature = new Feature({
			geometry: new GeometryCollection([
				new Point([0, 0]),
				new Point([1, 1]),
			]),
		});

		// Warm cache for zoom: 1 children first
		gcStyleFn({zoom: 1}, gcFeature);

		const sym = Symbol("sideEffect");
		const symbolGetterEnv: MapsightStyleFunctionEnv = {zoom: 1};
		Object.defineProperty(symbolGetterEnv, sym, {
			enumerable: true,
			get() {
				symbolGetterEnv.zoom = (symbolGetterEnv.zoom as number) + 1;
				return symbolGetterEnv.zoom;
			},
		});

		const gcStyles = gcStyleFn(symbolGetterEnv, gcFeature) as Style[];
		expect(gcStyles).toHaveLength(2);
		// Second child sees mutated zoom (> 1) and renders green instead of stale cached red
		expect(
			(gcStyles[1]?.getImage() as CircleStyle)?.getFill()?.getColor(),
		).toBe("green");
	});

	it("evaluates stateful Proxy get traps only once and keeps GeometryCollection child hashes fresh after mid-render env mutations", () => {
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {
				circle: CircleStyle,
				fill: Fill,
				style: Style,
			},
			allowedProps: ["mutator"],
			declarationHashFunction: (_env, _props, envHash, geometryType) =>
				`${envHash}|${geometryType}`,
			declarationFunction: (env) => ({
				default: {
					image: {type: {value: "circle"}},
					circle: {
						radius: {value: 4},
						fill: {
							color: {
								value:
									env.zoom === 1
										? "red"
										: env.zoom === 2
											? "green"
											: "blue",
							},
						},
					},
				},
			}),
		});

		const pointFeature = new Feature({geometry: new Point([0, 0])});
		// Warm zoom-1 (red) and zoom-2 (green) styles
		expect(
			(
				(
					styleFunction({zoom: 1}, pointFeature) as Style[]
				)[0]?.getImage() as CircleStyle
			)
				?.getFill()
				?.getColor(),
		).toBe("red");
		expect(
			(
				(
					styleFunction({zoom: 2}, pointFeature) as Style[]
				)[0]?.getImage() as CircleStyle
			)
				?.getFill()
				?.getColor(),
		).toBe("green");

		// Stateful Proxy trap must be evaluated once per render call (zoom=1 -> red, not zoom=2 -> green)
		let proxyReads = 0;
		const statefulProxy: MapsightStyleFunctionEnv = new Proxy(
			{zoom: 0},
			{
				get(target, prop, receiver) {
					if (prop === "zoom") {
						proxyReads += 1;
						return proxyReads;
					}
					return Reflect.get(target, prop, receiver) as unknown;
				},
			},
		);
		const firstProxyStyles = styleFunction(
			statefulProxy,
			pointFeature,
		) as Style[];
		expect(proxyReads).toBe(1);
		expect(
			(firstProxyStyles[0]?.getImage() as CircleStyle)
				?.getFill()
				?.getColor(),
		).toBe("red");

		// GeometryCollection: warm zoom-1 children first, then render a feature whose
		// nested property getter mutates env.zoom = 10 during props serialization.
		const gcEnv: MapsightStyleFunctionEnv = {zoom: 1};
		const plainGcFeature = new Feature({
			geometry: new GeometryCollection([
				new Point([0, 0]),
				new Point([1, 1]),
			]),
		});
		const warmedGcStyles = styleFunction(gcEnv, plainGcFeature) as Style[];
		expect(
			warmedGcStyles.map((s) =>
				(s.getImage() as CircleStyle)?.getFill()?.getColor(),
			),
		).toEqual(["red", "red"]);

		const mutatingProp = {};
		Object.defineProperty(mutatingProp, "trigger", {
			enumerable: true,
			get() {
				gcEnv.zoom = 10;
				return "done";
			},
		});
		const mutatingGcFeature = new Feature({
			geometry: new GeometryCollection([
				new Point([0, 0]),
				new Point([1, 1]),
			]),
			mutator: mutatingProp,
		});
		const mutatedGcStyles = styleFunction(
			gcEnv,
			mutatingGcFeature,
		) as Style[];
		expect(
			mutatedGcStyles.map((s) =>
				(s.getImage() as CircleStyle)?.getFill()?.getColor(),
			),
		).toEqual(["blue", "blue"]);
	});

	it("preserves native JSON.stringify semantics for mutating array getters, stateful descriptor Proxies, and key-dependent toJSON", () => {
		const observedHashes: string[] = [];
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {fill: Fill, style: Style},
			allowedProps: ["seq"],
			declarationHashFunction: (_env, props, envHash, geometryType) => {
				observedHashes.push(envHash);
				return `${envHash}|${geometryType}|${typeof props.seq === "number" ? props.seq : ""}`;
			},
			declarationFunction: () => ({
				default: {fill: {color: {value: "#123"}}},
			}),
		});

		let seq = 0;
		const run = (env: MapsightStyleFunctionEnv) => {
			seq += 1;
			styleFunction(env, new Feature({geometry: new Point([0, 0]), seq}));
			return observedHashes.at(-1)!;
		};

		// 1. Mutating array element getter (size[0] changes size[1] from 2 to 7)
		const mutatingSize: number[] = [0, 2];
		Object.defineProperty(mutatingSize, 0, {
			enumerable: true,
			get() {
				mutatingSize[1] = 7;
				return 1;
			},
		});
		expect(run({size: mutatingSize})).toBe('{"size":[1,7]}');

		// 2. Stateful Proxy getOwnPropertyDescriptor trap (invoked once per key, matching JSON.stringify)
		let descriptorReads = 0;
		const descProxy: MapsightStyleFunctionEnv = new Proxy(
			{zoom: 1},
			{
				getOwnPropertyDescriptor(target, prop) {
					if (prop === "zoom") {
						descriptorReads += 1;
					}
					return Reflect.getOwnPropertyDescriptor(target, prop);
				},
			},
		);
		expect(run(descProxy)).toBe('{"zoom":1}');
		expect(descriptorReads).toBe(1);

		// 3. Key-dependent nested toJSON(key) context inside an array
		const keyDependent = {
			toJSON(key: string) {
				return key === "0" ? 1 : 2;
			},
		};
		expect(
			run({
				items: [keyDependent, keyDependent] as unknown as number[],
			}),
		).toBe('{"items":[1,2]}');
	});
});
