import LRUCache from "ol/structs/LRUCache.js";
import CircleStyle from "ol/style/Circle.js";
import Fill from "ol/style/Fill.js";
import Icon from "ol/style/Icon.js";
import RegularShape from "ol/style/RegularShape.js";
import Stroke from "ol/style/Stroke.js";
import Style from "ol/style/Style.js";
import Text from "ol/style/Text.js";

import {describe, expect, it} from "vitest";

import type {RootStyleDeclaration} from "@mapsight/lib-ol/index";
import declarationToStyle from "@mapsight/lib-ol/style/declarationToStyle";

import {
	inspectDeclaration,
	isLossy,
	normalizeDeclaration,
	normalizeGroupedDeclaration,
	parsePair,
	toFlatStyle,
	withFlatStyleNormalization,
} from "./normalizer.ts";

const CONSTRUCTORS = {
	style: Style,
	fill: Fill,
	stroke: Stroke,
	text: Text,
	icon: Icon,
	circle: CircleStyle,
	regularShape: RegularShape,
};

describe("Stage 1: normalizeDeclaration", () => {
	it("returns legacy declaration trees by reference without allocating", () => {
		const legacy = {
			zIndex: {value: 2},
			text: {text: {value: "A"}, offsetX: {value: 5}},
		};
		expect(normalizeDeclaration(legacy)).toBe(legacy);
	});

	it("normalizes canonical flat segments to constructor keys", () => {
		const canonical = {
			z: {index: {value: 3}},
			image: {type: {value: "shape"}},
			shape: {
				points: {value: 4},
				radius: {value: 6},
				rotate: {with: {view: {value: true}}},
			},
			stroke: {
				line: {dash: {value: "4, 2"}, cap: {value: "round"}},
				miter: {limit: {value: 8}},
			},
			text: {
				value: {value: "Stop"},
				offset: {x: {value: 4}, y: {value: -6}},
				align: {value: "left"},
				baseline: {value: "bottom"},
			},
		};
		expect(normalizeDeclaration(canonical)).toEqual({
			zIndex: {value: 3},
			image: {type: {value: "regularShape"}},
			regularShape: {
				points: {value: 4},
				radius: {value: 6},
				rotateWithView: {value: true},
			},
			stroke: {
				lineDash: {value: "4, 2"},
				lineCap: {value: "round"},
				miterLimit: {value: 8},
			},
			text: {
				text: {value: "Stop"},
				offsetX: {value: 4},
				offsetY: {value: -6},
				textAlign: {value: "left"},
				textBaseline: {value: "bottom"},
			},
		});
	});

	it("splits canonical icon pair strings into X/Y constructor keys", () => {
		const normalized = normalizeDeclaration({
			image: {type: {value: "icon"}},
			icon: {
				src: {value: "marker.svg"},
				size: {value: "24 32"},
				anchor: {value: "12px 32px"},
				offset: {value: "[2, 4]"},
			},
		});
		expect(normalized).toEqual({
			image: {type: {value: "icon"}},
			icon: {
				src: {value: "marker.svg"},
				sizeX: {value: "24"},
				sizeY: {value: "32"},
				anchorX: {value: "12px"},
				anchorY: {value: "32px"},
				offsetX: {value: "2"},
				offsetY: {value: "4"},
			},
		});
	});

	it("reports alias conflicts, inert aliases, unknown flat segments, and unparsable pairs", () => {
		const {declaration, diagnostics} = inspectDeclaration({
			zIndex: {value: 1},
			z: {index: {value: 2}},
			text: {
				offsetx: {value: 9},
				offset: {z: {value: 1}},
			},
			icon: {
				size: {value: "not-a-pair"},
			},
		});
		expect((declaration as {zIndex: {value: number}}).zIndex.value).toBe(2);
		expect(diagnostics.map((d) => d.code)).toEqual([
			"alias-conflict",
			"inert-alias",
			"unknown-flat-segment",
			"unparsable-pair",
		]);
	});

	it("wraps styleOptions declarationFunction via withFlatStyleNormalization", () => {
		const raw = {
			declarationFunction: () => ({
				default: {
					z: {index: {value: 7}},
					fill: {color: {value: "#fff"}},
				},
			}),
		};
		const wrapped = withFlatStyleNormalization(raw);
		expect(wrapped.declarationFunction()).toEqual({
			default: {zIndex: {value: 7}, fill: {color: {value: "#fff"}}},
		});

		const groupedLegacy = {default: {zIndex: {value: 1}}};
		expect(normalizeGroupedDeclaration(groupedLegacy)).toBe(groupedLegacy);
	});

	it("matches real declarationToStyle OpenLayers Style instances", () => {
		const legacyDecl: RootStyleDeclaration = {
			zIndex: {value: 5},
			stroke: {
				color: {value: "#1b4965"},
				width: {value: "3"},
				lineDash: {value: "4, 2"},
				lineCap: {value: "round"},
			},
			text: {
				text: {value: "Station"},
				offsetX: {value: 8},
				textAlign: {value: "left"},
			},
		};
		const flatDecl = {
			z: {index: {value: 5}},
			stroke: {
				color: {value: "#1b4965"},
				width: {value: "3"},
				line: {dash: {value: "4, 2"}, cap: {value: "round"}},
			},
			text: {
				value: {value: "Station"},
				offset: {x: {value: 8}},
				align: {value: "left"},
			},
		};
		const legacyStyle = declarationToStyle(
			CONSTRUCTORS,
			legacyDecl,
			"style",
			undefined,
			new LRUCache(10),
		)!;
		const normalizedStyle = declarationToStyle(
			CONSTRUCTORS,
			normalizeDeclaration(flatDecl) as unknown as RootStyleDeclaration,
			"style",
			undefined,
			new LRUCache(10),
		)!;
		expect(normalizedStyle.getZIndex()).toBe(legacyStyle.getZIndex());
		expect(normalizedStyle.getStroke()?.getLineDash()).toEqual(
			legacyStyle.getStroke()?.getLineDash(),
		);
		expect(normalizedStyle.getStroke()?.getLineCap()).toBe(
			legacyStyle.getStroke()?.getLineCap(),
		);
		expect(normalizedStyle.getText()?.getText()).toBe(
			legacyStyle.getText()?.getText(),
		);
		expect(normalizedStyle.getText()?.getOffsetX()).toBe(
			legacyStyle.getText()?.getOffsetX(),
		);
		expect(normalizedStyle.getText()?.getTextAlign()).toBe(
			legacyStyle.getText()?.getTextAlign(),
		);
	});
});

describe("parsePair", () => {
	it("parses pair arrays and strings and rejects malformed inputs", () => {
		expect(parsePair([10, 20])).toEqual([10, 20]);
		expect(parsePair("10 20")).toEqual(["10", "20"]);
		expect(parsePair("10px, -20.5px")).toEqual(["10px", "-20.5px"]);
		expect(parsePair("[0.5, 1]")).toEqual(["0.5", "1"]);
		expect(parsePair("10")).toBeNull();
		expect(parsePair("10 20 30")).toBeNull();
		expect(parsePair(12)).toBeNull();
	});
});

describe("Stage 2: toFlatStyle", () => {
	it("converts circles, strokes, padding, scale, and z-index cleanly", () => {
		const {style, diagnostics} = toFlatStyle({
			image: {type: {value: "circle"}},
			circle: {
				radius: {value: 5},
				scale: {value: "1.5 2"},
				displacement: {value: "2, -3"},
				fill: {color: {value: "red"}},
			},
			zIndex: {value: 2},
			stroke: {
				lineDash: {value: "4 4"},
				color: {value: "blue"},
				width: {value: "2"},
				widthOffset: {value: "1.5"},
			},
			text: {
				text: {value: "Hi"},
				padding: {value: "2 4"},
			},
		});
		expect(style).toEqual({
			"circle-radius": 5,
			"circle-scale": [1.5, 2],
			"circle-displacement": [2, -3],
			"circle-fill-color": "red",
			"z-index": 2,
			"stroke-line-dash": [4, 4],
			"stroke-color": "blue",
			"stroke-width": 3.5,
			"text-value": "Hi",
			"text-padding": [2, 4, 2, 4],
		});
		expect(isLossy(diagnostics)).toBe(false);
	});

	it("composes Mapsight paint opacity and minOpacity into color", () => {
		const {style, diagnostics} = toFlatStyle({
			fill: {color: {value: "rgba(255,0,0,0)"}, minOpacity: {value: 0.5}},
		});
		expect(style).toEqual({"fill-color": [255, 0, 0, 0.5]});
		expect(diagnostics.map((d) => d.code)).toEqual(["composed"]);
	});

	it("returns null when display is none", () => {
		const {style} = toFlatStyle({
			display: {value: "none"},
			fill: {color: {value: "red"}},
		});
		expect(style).toBeNull();
	});

	it("ignores image symbolizers without matching image-type or required fields", () => {
		const {style, diagnostics} = toFlatStyle({
			circle: {radius: {value: 5}},
			fill: {color: {value: "red"}},
		});
		expect(style).toEqual({"fill-color": "red"});
		expect(diagnostics.some((d) => d.code === "inactive-image")).toBe(true);

		const invalidShape = toFlatStyle({
			image: {type: {value: "regularShape"}},
			regularShape: {points: {value: 0}, radius: {value: 5}},
		});
		expect(invalidShape.style).toEqual({});
	});

	it("flags Mapsight-only geometry and string false booleans as lossy", () => {
		const {diagnostics} = toFlatStyle({
			geometry: {value: "vertices"},
			text: {text: {value: "X"}, overflow: {value: "false"}},
		});
		expect(isLossy(diagnostics)).toBe(true);
		expect(diagnostics.map((d) => d.code)).toContain("mapsight-only");
		expect(diagnostics.map((d) => d.code)).toContain("type-mismatch");
	});
});
