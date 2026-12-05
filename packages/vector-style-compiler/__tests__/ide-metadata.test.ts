import {readFileSync} from "node:fs";

import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import type CircleStyle from "ol/style/Circle";
import type Icon from "ol/style/Icon";

import {describe, expect, it} from "vitest";

import compile from "../src/js/index.ts";
import {loadStyleModule} from "./helpers/loadStyleModule.ts";

type CustomCssProperty = {
	name: string;
	description: string;
	deprecated: boolean | string;
	sinceVersion: string;
};

type CssCustomData = {
	properties: Array<{name: string; status: string}>;
};

type WebTypesData = {
	contributions: {
		css: {
			properties: Array<{name: string; deprecated: boolean | string}>;
		};
	};
};

const customProperties = JSON.parse(
	readFileSync(
		new URL("../src/data/custom-css-properties.json", import.meta.url),
		"utf8",
	),
) as CustomCssProperty[];

const cssData = JSON.parse(
	readFileSync(
		new URL(
			"../src/data/generated/mapsight-vector-style.css-data.json",
			import.meta.url,
		),
		"utf8",
	),
) as CssCustomData;

const webTypes = JSON.parse(
	readFileSync(
		new URL(
			"../src/data/generated/mapsight-vector-style.web-types.json",
			import.meta.url,
		),
		"utf8",
	),
) as WebTypesData;

const DEAD_OR_INERT_NAMES = [
	"fill-minopacity",
	"icon-anchorx",
	"icon-anchory",
	"icon-offsetx",
	"icon-offsety",
	"icon-sizex",
	"icon-sizey",
	"icon-snaptopixel",
	"image-circle-fill-color",
	"image-circle-radius",
	"stroke-linedash",
	"stroke-minopacity",
	"stroke-widthoffset",
	"text-alignment",
	"text-offsetx",
	"text-offsety",
	"text-testalign",
	"text-textalign",
	"text-textbaseline",
	"zindex",
];

const CORRECTED_CASE_SENSITIVE_NAMES = [
	"fill-minOpacity",
	"icon-anchorX",
	"icon-anchorY",
	"icon-offsetX",
	"icon-offsetY",
	"icon-sizeX",
	"icon-sizeY",
	"icon-snapToPixel",
	"stroke-lineDash",
	"stroke-minOpacity",
	"stroke-widthOffset",
	"text-offsetX",
	"text-offsetY",
	"text-textAlign",
	"text-textBaseline",
	"zIndex",
];

const DATA_PNG =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";

describe("IDE metadata properties", () => {
	it("excludes dead, typo, and inert lowercase spellings from source and generated metadata", () => {
		const sourceNames = new Set(customProperties.map((p) => p.name));
		const cssDataNames = new Set(cssData.properties.map((p) => p.name));
		const webTypesNames = new Set(
			webTypes.contributions.css.properties.map((p) => p.name),
		);

		for (const deadName of DEAD_OR_INERT_NAMES) {
			expect(sourceNames.has(deadName)).toBe(false);
			expect(cssDataNames.has(deadName)).toBe(false);
			expect(webTypesNames.has(deadName)).toBe(false);
		}
	});

	it("includes every case-sensitive runtime property in source and generated metadata", () => {
		const sourceNames = new Set(customProperties.map((p) => p.name));
		const cssDataNames = new Set(cssData.properties.map((p) => p.name));
		const webTypesNames = new Set(
			webTypes.contributions.css.properties.map((p) => p.name),
		);

		for (const name of CORRECTED_CASE_SENSITIVE_NAMES) {
			expect(sourceNames.has(name)).toBe(true);
			expect(cssDataNames.has(name)).toBe(true);
			expect(webTypesNames.has(name)).toBe(true);
		}

		// Every primary property in source must appear in both generated files.
		for (const property of customProperties) {
			expect(cssDataNames.has(property.name)).toBe(true);
			expect(webTypesNames.has(property.name)).toBe(true);
		}
	});

	it("marks icon-snapToPixel as deprecated in source and generated metadata", () => {
		const sourceEntry = customProperties.find(
			(p) => p.name === "icon-snapToPixel",
		);
		const cssEntry = cssData.properties.find(
			(p) => p.name === "icon-snapToPixel",
		);
		const webTypesEntry = webTypes.contributions.css.properties.find(
			(p) => p.name === "icon-snapToPixel",
		);

		expect(sourceEntry?.deprecated).toBeTruthy();
		expect(cssEntry?.status).toBe("obsolete");
		expect(webTypesEntry?.deprecated).toBeTruthy();
	});

	it("verifies every non-deprecated documented property takes effect in the runtime", async () => {
		const verified = new Set<string>();

		const circleStyleFn = await loadStyleModule(
			compile(`* {
				image-type: circle;
				circle-fill-color: rgb(1, 2, 3);
				circle-radius: 7;
				circle-stroke-color: rgb(4, 5, 6);
				circle-stroke-width: 2;
				fill-color: rgba(255, 0, 0, 0);
				fill-minOpacity: 0.4;
				stroke-color: rgba(0, 255, 0, 0);
				stroke-lineDash: "4, 6";
				stroke-minOpacity: 0.7;
				stroke-widthOffset: 3;
				text-fill-color: rgb(7, 8, 9);
				text-font: "14px sans-serif";
				text-offsetX: 11;
				text-offsetY: -5;
				text-placement: line;
				text-stroke-color: rgb(10, 11, 12);
				text-stroke-width: 3;
				text-text: "Label";
				text-textAlign: left;
				text-textBaseline: top;
				zIndex: 9;
			}`),
		);

		const [circleResult] = circleStyleFn(
			{},
			new Feature(new Point([0, 0])),
		);
		const circle = circleResult?.getImage() as CircleStyle;
		expect(circle.getFill()?.getColor()).toBe("rgb(1, 2, 3)");
		expect(circle.getRadius()).toBe(7);
		expect(circle.getStroke()?.getColor()).toBe("rgb(4, 5, 6)");
		expect(Number(circle.getStroke()?.getWidth())).toBe(2);
		expect(circleResult?.getFill()?.getColor()).toEqual([255, 0, 0, 0.4]);
		expect(circleResult?.getStroke()?.getColor()).toEqual([0, 255, 0, 0.7]);
		expect(circleResult?.getStroke()?.getLineDash()).toEqual([4, 6]);
		expect(circleResult?.getStroke()?.getWidth()).toBe(4);
		expect(circleResult?.getText()?.getFill()?.getColor()).toBe(
			"rgb(7, 8, 9)",
		);
		expect(circleResult?.getText()?.getFont()).toBe("14px sans-serif");
		expect(circleResult?.getText()?.getOffsetX()).toBe(11);
		expect(circleResult?.getText()?.getOffsetY()).toBe(-5);
		expect(circleResult?.getText()?.getPlacement()).toBe("line");
		expect(circleResult?.getText()?.getStroke()?.getColor()).toBe(
			"rgb(10, 11, 12)",
		);
		expect(Number(circleResult?.getText()?.getStroke()?.getWidth())).toBe(
			3,
		);
		expect(circleResult?.getText()?.getText()).toBe("Label");
		expect(circleResult?.getText()?.getTextAlign()).toBe("left");
		expect(circleResult?.getText()?.getTextBaseline()).toBe("top");
		expect(circleResult?.getZIndex()).toBe(9);

		for (const name of [
			"image-type",
			"circle-fill-color",
			"circle-radius",
			"circle-stroke-color",
			"circle-stroke-width",
			"fill-color",
			"fill-minOpacity",
			"stroke-color",
			"stroke-lineDash",
			"stroke-minOpacity",
			"stroke-widthOffset",
			"text-fill-color",
			"text-font",
			"text-offsetX",
			"text-offsetY",
			"text-placement",
			"text-stroke-color",
			"text-stroke-width",
			"text-text",
			"text-textAlign",
			"text-textBaseline",
			"zIndex",
		]) {
			verified.add(name);
		}

		const iconStyleFn = await loadStyleModule(
			compile(`* {
				image-type: icon;
				icon-src: "${DATA_PNG}";
				icon-anchorX: 12px;
				icon-anchorY: 16px;
				icon-offsetX: 4;
				icon-offsetY: 8;
				icon-opacity: 0.6;
				icon-scale: 1.5;
				icon-sizeX: 24;
				icon-sizeY: 32;
			}`),
		);

		const [iconResult] = iconStyleFn({}, new Feature(new Point([0, 0])));
		const icon = iconResult?.getImage() as Icon;
		expect(icon.getSrc()).toBe(DATA_PNG);
		expect(icon.getAnchor()).toEqual([12, 16]);
		expect(icon.getOpacity()).toBe(0.6);
		expect(icon.getScale()).toBe(1.5);
		expect(icon.getSize()).toEqual([24, 32]);
		// Icon sprite offset is applied in getOrigin().
		expect(icon.getOrigin()).toEqual([4, 8]);

		for (const name of [
			"icon-src",
			"icon-anchorX",
			"icon-anchorY",
			"icon-offsetX",
			"icon-offsetY",
			"icon-opacity",
			"icon-scale",
			"icon-sizeX",
			"icon-sizeY",
		]) {
			verified.add(name);
		}

		const extrusionStyleFn = await loadStyleModule(
			compile(`* {
				geometry: extrusionRoof;
				extrusion-height: 2;
				fill-color: red;
			}`),
		);
		const footprint = new Polygon([
			[
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
				[0, 0],
			],
		]);
		const [extrusionResult] = extrusionStyleFn({}, new Feature(footprint));
		const roof = extrusionResult?.getGeometry() as Polygon;
		expect(roof.getCoordinates()[0]?.[0]).toEqual([0, 2]);
		verified.add("geometry");
		verified.add("extrusion-height");

		const activeDocumentedNames = customProperties
			.filter((p) => !p.deprecated)
			.map((p) => p.name);
		expect(activeDocumentedNames.every((name) => verified.has(name))).toBe(
			true,
		);
	});
});
