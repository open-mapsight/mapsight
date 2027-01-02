import CircleStyle from "ol/style/Circle";
import Fill from "ol/style/Fill";
import Icon from "ol/style/Icon";
import RegularShape from "ol/style/RegularShape";
import Stroke from "ol/style/Stroke";
import Style from "ol/style/Style";
import Text from "ol/style/Text";

import {expect, it, vi} from "vitest";

import type {
	RootStyleDeclaration,
	StyleLiteral,
	StyleValues,
} from "../index.ts";
import declarationToStyle from "./declarationToStyle.ts";

const runtimeDeclaration = (declaration: Record<string, unknown>) =>
	declaration as Readonly<RootStyleDeclaration>;

const constructorsMap = {
	circle: CircleStyle,
	fill: Fill,
	icon: Icon,
	regularShape: RegularShape,
	stroke: Stroke,
	style: Style,
	text: Text,
};

it("skips Icon construction when icon is none so fill styles still apply", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "icon"}},
			icon: {value: "none"},
			fill: {color: {value: "rgba(0,127,0,0.3)"}},
			stroke: {color: {value: "darkgreen"}, width: {value: 2}},
		},
		"style",
		"icon-none-polygon",
	);

	expect(style).not.toBeNull();
	expect(style?.getImage()).toBeNull();
	expect(style?.getFill()?.getColor()).toBe("rgba(0,127,0,0.3)");
});

it("still constructs an Icon when src is a non-empty URL", () => {
	const src =
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";
	const style = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "icon"}},
			icon: {src: {value: src}},
		},
		"style",
		"icon-with-src",
	);

	expect(style?.getImage()).toBeInstanceOf(Icon);
	expect((style?.getImage() as Icon).getSrc()).toBe(src);
});

it("skips Icon construction when icon is none even if a merged src remains", () => {
	const icon = Object.assign(
		{value: "none" as const},
		{
			src: {
				value: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=",
			},
		},
	);
	const style = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "icon"}},
			icon,
			fill: {color: {value: "rgba(0,127,0,0.3)"}},
		},
		"style",
		"icon-none-with-merged-src",
	);

	expect(style?.getImage()).toBeNull();
	expect(style?.getFill()).not.toBeNull();
});

it("skips Icon construction when icon-src is empty", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "icon"}},
			icon: {src: {value: ""}},
			fill: {color: {value: "#007f00"}},
		},
		"style",
		"icon-empty-src",
	);

	expect(style?.getImage()).toBeNull();
	expect(style?.getFill()).not.toBeNull();
});

it("passes computed circle radii as numbers to OpenLayers", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "circle"}},
			circle: {radius: {value: "38"}, fill: {color: {value: "cyan"}}},
		},
		"style",
		"computed-radius",
	);
	const circle = style?.getImage() as CircleStyle;
	expect(circle.getRadius()).toBe(38);
	expect(circle.getSize()).toEqual([76, 76]);
});

it("raises transparent paint to minOpacity after applying opacity, keeping RGB", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			fill: {
				color: {value: "rgba(255,255,255,0)"},
				opacity: {value: 1},
				minOpacity: {value: 0.3},
			},
			stroke: {
				color: {value: "rgba(128,0,128,0.4)"},
				opacity: {value: 0.5},
				minOpacity: {value: "0.85"},
			},
		},
		"style",
		"min-opacity-transparent",
	);

	expect(style?.getFill()?.getColor()).toEqual([255, 255, 255, 0.3]);
	expect(style?.getStroke()?.getColor()).toEqual([128, 0, 128, 0.85]);
});

it("keeps paint alpha above minOpacity and ignores minOpacity without a color", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			fill: {
				color: {value: "rgba(0,0,255,0.6)"},
				minOpacity: {value: 0.3},
			},
			stroke: {width: {value: 2}, minOpacity: {value: 1}},
		},
		"style",
		"min-opacity-noop",
	);

	expect(style?.getFill()?.getColor()).toEqual([0, 0, 255, 0.6]);
	expect(style?.getStroke()?.getColor()).toBeNull();
});

it("adds widthOffset to the resolved stroke width", () => {
	const widened = declarationToStyle(
		constructorsMap,
		{
			stroke: {
				color: {value: "red"},
				width: {value: "3"},
				widthOffset: {value: 4},
			},
		},
		"style",
		"width-offset",
	);
	const defaulted = declarationToStyle(
		constructorsMap,
		{stroke: {color: {value: "red"}, widthOffset: {value: "2"}}},
		"style",
		"width-offset-default",
	);
	const clamped = declarationToStyle(
		constructorsMap,
		{
			stroke: {
				color: {value: "red"},
				width: {value: 1},
				widthOffset: {value: -3},
			},
		},
		"style",
		"width-offset-clamped",
	);

	expect(widened?.getStroke()?.getWidth()).toBe(7);
	expect(defaulted?.getStroke()?.getWidth()).toBe(3);
	expect(clamped?.getStroke()?.getWidth()).toBe(0);
});

it("constructs nested styles even when a nested property is named value", () => {
	const style = declarationToStyle(
		constructorsMap,
		{
			text: {
				text: {value: "Label"},
				font: {value: "14px sans-serif"},
				value: {value: "Hello"},
			} as unknown as Record<string, {value: string | number}>,
		},
		"style",
		"nested-value-prop",
	);

	expect(style?.getText()).toBeInstanceOf(Text);
	expect(style?.getText()?.getText()).toBe("Label");
	expect(style?.getText()?.getFont()).toBe("14px sans-serif");
});

it("constructs a single RegularShape without duplicating it on the Style options", () => {
	const regularShapeCalls = vi.fn();
	const styleOptionsSpy = vi.fn();

	class TrackedRegularShape extends RegularShape {
		constructor(options: ConstructorParameters<typeof RegularShape>[0]) {
			regularShapeCalls(options);
			super(options);
		}
	}

	class TrackedStyle extends Style {
		constructor(options: ConstructorParameters<typeof Style>[0]) {
			styleOptionsSpy(options);
			super(options);
		}
	}

	const trackedConstructorsMap = {
		...constructorsMap,
		regularShape: TrackedRegularShape,
		style: TrackedStyle,
	};

	const style = declarationToStyle(
		trackedConstructorsMap,
		{
			image: {type: {value: "regularShape"}},
			regularShape: {
				points: {value: "5"},
				radius: {value: "10"},
				radius2: {value: "4"},
				angle: {value: "0"},
				rotation: {value: "0.5"},
				scale: {value: "1.5"},
				displacement: {value: "2, -3"},
				fill: {color: {value: "#0071ad"}},
				stroke: {color: {value: "#fff"}, width: {value: "2"}},
			},
		},
		"style",
		"single-regular-shape",
	);

	expect(regularShapeCalls).toHaveBeenCalledTimes(1);
	const passedStyleOptions = styleOptionsSpy.mock.calls[0]?.[0] as Record<
		string,
		unknown
	>;
	expect("regularShape" in passedStyleOptions).toBe(false);

	const shape = style?.getImage() as RegularShape;
	expect(shape).toBeInstanceOf(RegularShape);
	expect(shape.getPoints()).toBe(5);
	expect(shape.getRadius()).toBe(10);
	expect(shape.getRadius2()).toBe(4);
	expect(shape.getAngle()).toBe(0);
	expect(shape.getRotation()).toBe(0.5);
	expect(shape.getScale()).toBe(1.5);
	expect(shape.getDisplacement()).toEqual([2, -3]);
	expect(shape.getStroke()?.getWidth()).toBe(2);
});

it("skips regularShape when another image-type is selected", () => {
	const regularShapeCalls = vi.fn();

	class TrackedRegularShape extends RegularShape {
		constructor(options: ConstructorParameters<typeof RegularShape>[0]) {
			regularShapeCalls(options);
			super(options);
		}
	}

	const trackedConstructorsMap = {
		...constructorsMap,
		regularShape: TrackedRegularShape,
	};

	const style = declarationToStyle(
		trackedConstructorsMap,
		{
			image: {type: {value: "circle"}},
			circle: {radius: {value: "6"}, fill: {color: {value: "red"}}},
			regularShape: {points: {value: "3"}, radius: {value: "8"}},
		},
		"style",
		"circle-ignores-regular-shape",
	);

	expect(regularShapeCalls).not.toHaveBeenCalled();
	expect(style?.getImage()).toBeInstanceOf(CircleStyle);
});

it("coerces CSS string numeric properties cleanly and preserves zero values", () => {
	const src =
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";

	const strokeAndZIndex = declarationToStyle(
		constructorsMap,
		runtimeDeclaration({
			zIndex: {value: "45"},
			stroke: {
				color: {value: "black"},
				width: {value: "5"},
				lineDash: {value: "4, 8"},
				lineDashOffset: {value: "2.5"},
				miterLimit: {value: "12"},
				offset: {value: "-3"},
			},
			text: {
				text: {value: "Hi"},
				offsetX: {value: "12"},
				offsetY: {value: "-6"},
				rotation: {value: "0.75"},
				scale: {value: ["1.5", "2"]},
				maxAngle: {value: "1.2"},
				repeat: {value: "80"},
				padding: {value: "2 4 6 8"},
			},
		}),
		"style",
		"coerced-numeric-strings",
	);

	expect(strokeAndZIndex?.getZIndex()).toBe(45);
	expect(strokeAndZIndex?.getStroke()?.getWidth()).toBe(5);
	expect(strokeAndZIndex?.getStroke()?.getLineDash()).toEqual([4, 8]);
	expect(strokeAndZIndex?.getStroke()?.getLineDashOffset()).toBe(2.5);
	expect(strokeAndZIndex?.getStroke()?.getMiterLimit()).toBe(12);
	expect(strokeAndZIndex?.getStroke()?.getOffset()).toBe(-3);
	expect(strokeAndZIndex?.getText()?.getOffsetX()).toBe(12);
	expect(strokeAndZIndex?.getText()?.getOffsetY()).toBe(-6);
	expect(strokeAndZIndex?.getText()?.getRotation()).toBe(0.75);
	expect(strokeAndZIndex?.getText()?.getScale()).toEqual([1.5, 2]);
	expect(strokeAndZIndex?.getText()?.getMaxAngle()).toBe(1.2);
	expect(strokeAndZIndex?.getText()?.getRepeat()).toBe(80);
	expect(strokeAndZIndex?.getText()?.getPadding()).toEqual([2, 4, 6, 8]);

	const zeroAndIcon = declarationToStyle(
		constructorsMap,
		runtimeDeclaration({
			zIndex: {value: "0"},
			stroke: {color: {value: "red"}, width: {value: "0"}},
			image: {type: {value: "icon"}},
			icon: {
				src: {value: src},
				opacity: {value: "0"},
				rotation: {value: "0"},
				scale: {value: "0.5, 1.25"},
				displacement: {value: ["0", "-4"]},
			},
		}),
		"style",
		"coerced-zero-and-icon",
	);

	expect(zeroAndIcon?.getZIndex()).toBe(0);
	expect(zeroAndIcon?.getStroke()?.getWidth()).toBe(0);
	const icon = zeroAndIcon?.getImage() as Icon;
	expect(icon.getOpacity()).toBe(0);
	expect(icon.getRotation()).toBe(0);
	expect(icon.getScale()).toEqual([0.5, 1.25]);
	expect(icon.getDisplacement()).toEqual([0, -4]);

	const iconOptionsSpy = vi.fn();
	class TrackedIcon {
		options: Record<string, unknown>;
		constructor(options: Record<string, unknown>) {
			iconOptionsSpy(options);
			this.options = options;
		}
	}
	const trackedIconConstructors = {
		...constructorsMap,
		icon: TrackedIcon,
	};

	declarationToStyle(
		trackedIconConstructors,
		{
			image: {type: {value: "icon"}},
			icon: {
				src: {value: src},
				opacity: {value: "0.5"},
				width: {value: "32"},
				height: {value: "24"},
			},
		},
		"style",
		"coerced-icon-dimensions",
	);

	expect(iconOptionsSpy).toHaveBeenCalledWith(
		expect.objectContaining({
			src,
			opacity: 0.5,
			width: 32,
			height: 24,
		}),
	);
});

it("guards against NaN and invalid numeric strings without corrupting styles", () => {
	const src =
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";

	const style = declarationToStyle(
		constructorsMap,
		runtimeDeclaration({
			zIndex: {value: "undefined"},
			fill: {
				color: {value: "rgba(10,20,30,0.5)"},
				opacity: {value: "NaN"},
				minOpacity: {value: "abc"},
			},
			stroke: {
				color: {value: "red"},
				width: {value: "undefined"},
				widthOffset: {value: "2"},
				lineDash: {value: "4, NaN"},
				lineDashOffset: {value: ""},
				miterLimit: {value: "Infinity"},
			},
			image: {type: {value: "icon"}},
			icon: {
				src: {value: src},
				opacity: {value: "undefined"},
				scale: {value: ["0.5", "NaN"]},
				displacement: {value: "bad"},
			},
		}),
		"style",
		"nan-guarded",
	);

	expect(style?.getZIndex()).toBeUndefined();
	expect(style?.getFill()?.getColor()).toBe("rgba(10,20,30,0.5)");
	expect(style?.getStroke()?.getWidth()).toBe(3);
	expect(style?.getStroke()?.getLineDash()).toBeNull();
	expect(style?.getStroke()?.getLineDashOffset()).toBeUndefined();
	expect(style?.getStroke()?.getMiterLimit()).toBeUndefined();
	const icon = style?.getImage() as Icon;
	expect(icon.getOpacity()).toBe(1);
	expect(icon.getScale()).toBe(1);
	expect(icon.getDisplacement()).toEqual([0, 0]);
});

it.each([
	["empty string", ""],
	["auto", "auto"],
	["none", "none"],
	["null", null],
	["NaN", Number.NaN],
	["negative", "-5"],
	["omitted", undefined],
])(
	"omits Circle image when radius is %s instead of constructing a NaN shape",
	(label, invalidRadius) => {
		const circleCalls = vi.fn();
		class TrackedCircle extends CircleStyle {
			constructor(options: ConstructorParameters<typeof CircleStyle>[0]) {
				circleCalls(options);
				super(options);
			}
		}
		const trackedConstructors = {
			...constructorsMap,
			circle: TrackedCircle,
		};

		const circleDecl: Record<string, unknown> = {
			fill: {color: {value: "cyan"}},
		};
		if (invalidRadius !== undefined) {
			circleDecl.radius = {value: invalidRadius};
		}

		const style = declarationToStyle(
			trackedConstructors,
			runtimeDeclaration({
				image: {type: {value: "circle"}},
				circle: circleDecl,
				fill: {color: {value: "green"}},
			}),
			"style",
			`invalid-circle-radius-${label}`,
		);

		expect(circleCalls).not.toHaveBeenCalled();
		expect(style?.getImage()).toBeNull();
		expect(style?.getFill()?.getColor()).toBe("green");
	},
);

it("preserves Circle and RegularShape with radius 0", () => {
	const circleStyle = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "circle"}},
			circle: {radius: {value: "0"}, fill: {color: {value: "cyan"}}},
		},
		"style",
		"circle-radius-zero",
	);
	const circle = circleStyle?.getImage() as CircleStyle;
	expect(circle).toBeInstanceOf(CircleStyle);
	expect(circle.getRadius()).toBe(0);
	expect(circle.getSize()).toEqual([0, 0]);

	const shapeStyle = declarationToStyle(
		constructorsMap,
		{
			image: {type: {value: "regularShape"}},
			regularShape: {
				points: {value: "3"},
				radius: {value: 0},
				fill: {color: {value: "blue"}},
			},
		},
		"style",
		"regular-shape-radius-zero",
	);
	const shape = shapeStyle?.getImage() as RegularShape;
	expect(shape).toBeInstanceOf(RegularShape);
	expect(shape.getPoints()).toBe(3);
	expect(shape.getRadius()).toBe(0);
	expect(shape.getSize()).toEqual([0, 0]);
});

it.each([
	["empty string radius", {points: {value: 4}, radius: {value: ""}}],
	["auto radius", {points: {value: 4}, radius: {value: "auto"}}],
	["none radius", {points: {value: 4}, radius: {value: "none"}}],
	["null radius", {points: {value: 4}, radius: {value: null}}],
	["NaN radius", {points: {value: 4}, radius: {value: Number.NaN}}],
	["omitted radius", {points: {value: 4}}],
	["zero points", {points: {value: 0}, radius: {value: 6}}],
	["negative points", {points: {value: "-3"}, radius: {value: 6}}],
	["invalid points", {points: {value: "auto"}, radius: {value: 6}}],
	["null points", {points: {value: null}, radius: {value: 6}}],
	["omitted points", {radius: {value: 6}}],
])(
	"omits RegularShape image for %s instead of constructing a NaN shape",
	(label, regularShapeDecl) => {
		const shapeCalls = vi.fn();
		class TrackedRegularShape extends RegularShape {
			constructor(
				options: ConstructorParameters<typeof RegularShape>[0],
			) {
				shapeCalls(options);
				super(options);
			}
		}
		const trackedConstructors = {
			...constructorsMap,
			regularShape: TrackedRegularShape,
		};

		const style = declarationToStyle(
			trackedConstructors,
			runtimeDeclaration({
				image: {type: {value: "regularShape"}},
				regularShape: regularShapeDecl,
				stroke: {color: {value: "red"}, width: {value: 2}},
			}),
			"style",
			`invalid-regular-shape-${label}`,
		);

		expect(shapeCalls).not.toHaveBeenCalled();
		expect(style?.getImage()).toBeNull();
		expect(style?.getStroke()?.getColor()).toBe("red");
	},
);

it("validates numeric array dimensions for scale, displacement, offset, padding, and lineDash", () => {
	const src =
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";

	const invalidDims = declarationToStyle(
		constructorsMap,
		runtimeDeclaration({
			image: {type: {value: "icon"}},
			icon: {
				src: {value: src},
				scale: {value: [1.5]},
				displacement: {value: "5"},
				offset: {value: "5"},
			},
			text: {
				text: {value: "Hi"},
				scale: {value: "1 2 3"},
				padding: {value: "1 2 3 4 5"},
			},
		}),
		"style",
		"invalid-array-dimensions",
	);

	const invalidIcon = invalidDims?.getImage() as Icon;
	expect(invalidIcon.getScale()).toBe(1);
	expect(invalidIcon.getDisplacement()).toEqual([0, 0]);
	expect(invalidIcon.getOrigin()).toEqual([0, 0]);
	expect(invalidDims?.getText()?.getScale()).toBeUndefined();
	expect(invalidDims?.getText()?.getPadding()).toBeNull();

	const validPairAndShorthands = declarationToStyle(
		constructorsMap,
		runtimeDeclaration({
			stroke: {
				color: {value: "black"},
				lineDash: {value: "2, 4, 6"},
			},
			image: {type: {value: "icon"}},
			icon: {
				src: {value: src},
				scale: {value: [1.5, 2]},
				displacement: {value: "5, -5"},
				offset: {value: "4, 8"},
			},
			text: {
				text: {value: "Hi"},
				padding: {value: "2 4"},
			},
		}),
		"style",
		"valid-array-dimensions-2",
	);

	expect(validPairAndShorthands?.getStroke()?.getLineDash()).toEqual([
		2, 4, 6,
	]);
	const validIcon = validPairAndShorthands?.getImage() as Icon;
	expect(validIcon.getScale()).toEqual([1.5, 2]);
	expect(validIcon.getDisplacement()).toEqual([5, -5]);
	expect(validIcon.getOrigin()).toEqual([4, 8]);
	expect(validPairAndShorthands?.getText()?.getPadding()).toEqual([
		2, 4, 2, 4,
	]);

	const paddingOne = declarationToStyle(
		constructorsMap,
		{text: {text: {value: "A"}, padding: {value: "6"}}},
		"style",
		"padding-shorthand-1",
	);
	expect(paddingOne?.getText()?.getPadding()).toEqual([6, 6, 6, 6]);

	const paddingThree = declarationToStyle(
		constructorsMap,
		{text: {text: {value: "B"}, padding: {value: "1 2 3"}}},
		"style",
		"padding-shorthand-3",
	);
	expect(paddingThree?.getText()?.getPadding()).toEqual([1, 2, 3, 2]);
});

it("keeps exported StyleLiteral, StyleValues, and RootStyleDeclaration types backwards-compatible", () => {
	const literal: StyleLiteral = {};
	literal.scale = "0.5";
	literal.padding = "2 4";
	literal.displacement = "1, 2";
	literal.offset = [4, 8];
	const firstOffset: number | undefined = literal.offset?.[0];
	expect(firstOffset).toBe(4);

	const values: StyleValues = {
		width: {value: 2},
		color: {value: "red"},
	};
	const val: string | number | undefined = values.width?.value;
	expect(val).toBe(2);

	const decl: RootStyleDeclaration = {
		zIndex: {value: 10},
		image: {type: {value: "regularShape"}},
		regularShape: {points: {value: 3}, radius: {value: 6}},
	};
	const zIndex: number | undefined = decl.zIndex?.value;
	expect(zIndex).toBe(10);
});
