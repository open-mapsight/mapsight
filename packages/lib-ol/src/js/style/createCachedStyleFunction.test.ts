import Feature from "ol/Feature";
import GeometryCollection from "ol/geom/GeometryCollection";
import type MultiPolygon from "ol/geom/MultiPolygon";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import Fill from "ol/style/Fill";
import Style from "ol/style/Style";
import Text from "ol/style/Text";

import {afterEach, describe, expect, it, vi} from "vitest";

import createCachedStyleFunction from "./createCachedStyleFunction.ts";

it("exposes geometry collection child indexes to style env and cache keys", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {
			fill: Fill,
			style: Style,
			text: Text,
		},
		declarationHashFunction: (env, _props, envHash, geometryType) =>
			[
				envHash,
				geometryType,
				Number(env.geometryCollectionIndex),
				Number(env.geometryCollectionTypeIndex),
			].join("|"),
		declarationFunction: (env, _props, geometryType) => {
			if (geometryType === "Point") {
				return {
					default: {
						text: {
							text: {
								value: `${Number(env.geometryCollectionIndex)}:${Number(env.geometryCollectionTypeIndex)}`,
							},
						},
					},
				};
			}

			return {
				default: {
					fill: {
						color: {value: "#000"},
					},
				},
			};
		},
	});

	const feature = new Feature(
		new GeometryCollection([
			new Polygon([
				[
					[0, 0],
					[0, 1],
					[1, 1],
					[0, 0],
				],
			]),
			new Point([1, 1]),
			new Point([2, 2]),
		]),
	);

	const styles = styleFunction({}, feature) as Style[];
	const pointLabels = styles
		.map((style) => style.getText()?.getText())
		.filter((text): text is string => typeof text === "string");

	expect(pointLabels).toEqual(["1:0", "2:1"]);
});

it("draws extrusion groups on the roof and walls of the feature's polygon", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {
			fill: Fill,
			style: Style,
			text: Text,
		},
		declarationHashFunction: (env, _props, envHash, geometryType) =>
			[envHash, geometryType].join("|"),
		// As compiled from `geometry: extrusion…; extrusion-height: 2;`.
		declarationFunction: () => ({
			default: {
				geometry: {value: "extrusionRoof"},
				extrusion: {height: {value: 2}},
				fill: {color: {value: "#c00"}},
			},
			walls: {
				geometry: {value: "extrusionShadedWalls"},
				extrusion: {height: {value: "2"}},
				fill: {color: {value: "#600"}},
			},
		}),
	});

	const feature = new Feature(
		new Polygon([
			[
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
				[0, 0],
			],
		]),
	);

	const [roof, walls] = styleFunction({}, feature) as Style[];

	expect((roof!.getGeometry() as Polygon).getCoordinates()[0]![0]).toEqual([
		0, 2,
	]);
	expect((walls!.getGeometry() as MultiPolygon).getPolygons()).toHaveLength(
		1,
	);
});

it("reuses collection child extrusions and invalidates them after editing", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {fill: Fill, style: Style},
		declarationHashFunction: (_env, _props, envHash, geometryType) =>
			[envHash, geometryType].join("|"),
		declarationFunction: () => ({
			default: {
				geometry: {value: "extrusionRoof"},
				extrusion: {height: {value: 1}},
				fill: {color: {value: "red"}},
			},
		}),
	});
	const child = new Polygon([
		[
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1],
			[0, 0],
		],
	]);
	const feature = new Feature(
		new GeometryCollection([new GeometryCollection([child])]),
	);
	const roof = () =>
		(styleFunction({}, feature) as Style[])[0]!.getGeometry() as Polygon;
	const first = roof();
	expect(roof()).toBe(first);
	expect(child.getCoordinates()[0]![0]).toEqual([0, 0]);
	child.translate(2, 0);
	expect(roof()).not.toBe(first);
	expect(roof().getCoordinates()[0]![0]).toEqual([2, 1]);
});

it("exposes compiled allowedProps on the style function", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {
			fill: Fill,
			style: Style,
			text: Text,
		},
		allowedProps: ["myHostKey", "occupancyTrendString"],
		declarationHashFunction: (env, _props, envHash, geometryType) =>
			[envHash, geometryType].join("|"),
		declarationFunction: () => ({
			default: {
				fill: {
					color: {value: "#000"},
				},
			},
		}),
	});

	expect(styleFunction.allowedProps).toEqual([
		"myHostKey",
		"occupancyTrendString",
	]);
});

it("exposes allowedProps: false when the style hashes every prop", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {
			fill: Fill,
			style: Style,
			text: Text,
		},
		declarationHashFunction: (env, _props, envHash, geometryType) =>
			[envHash, geometryType].join("|"),
		declarationFunction: () => ({
			default: {
				fill: {
					color: {value: "#000"},
				},
			},
		}),
	});

	expect(styleFunction.allowedProps).toBe(false);
});

it("preserves falsy allowedProps values (0, false, empty string) in style evaluation and cache keys", () => {
	const styleFunction = createCachedStyleFunction({
		constructorsMap: {
			style: Style,
			text: Text,
		},
		allowedProps: ["count", "enabled", "label"],
		declarationHashFunction: (_env, props, envHash, geometryType) =>
			[envHash, geometryType, JSON.stringify(props)].join("|"),
		declarationFunction: (_env, props) => ({
			default: {
				text: {
					text: {
						value: JSON.stringify(props),
					},
				},
			},
		}),
	});

	const falsyFeature = new Feature({
		geometry: new Point([0, 0]),
		count: 0,
		enabled: false,
		label: "",
	});
	const missingFeature = new Feature(new Point([0, 0]));

	const [falsyStyle] = styleFunction({}, falsyFeature) as Style[];
	const [missingStyle] = styleFunction({}, missingFeature) as Style[];

	expect(falsyStyle?.getText()?.getText()).toBe(
		JSON.stringify({count: 0, enabled: false, label: ""}),
	);
	expect(missingStyle?.getText()?.getText()).toBe(JSON.stringify({}));
});

describe("a style name the style sheet does not have", () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

	afterEach(() => {
		warn.mockClear();
		vi.unstubAllEnvs();
	});

	const draw = (style: string, allowedStyles = ["places", "trams"]) => {
		const styleFunction = createCachedStyleFunction({
			constructorsMap: {fill: Fill, style: Style, text: Text},
			allowedStyles,
			declarationHashFunction: (_env, _props, _hash, type, name) =>
				[type, name].join("|"),
			declarationFunction: () => ({}),
		});
		for (const id of [1, 2]) {
			styleFunction(
				{style},
				new Feature({id, geometry: new Point([0, 0])}),
			);
		}
	};

	it("is reported once in development, with the names it has", () => {
		vi.stubEnv("NODE_ENV", "development");
		draw("plcaes");
		expect(warn.mock.calls).toEqual([
			[
				'[mapsight] The compiled style sheet has no style "plcaes", so only rules without a style name apply. Its styles are: places, trams.',
			],
		]);
	});

	it("is not reported if the style sheet names no styles, or in production", () => {
		vi.stubEnv("NODE_ENV", "development");
		draw("places");
		draw("default");
		draw("places", []);
		vi.stubEnv("NODE_ENV", "production");
		draw("plcaes");
		expect(warn).not.toHaveBeenCalled();
	});
});
