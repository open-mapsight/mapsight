/** Options of every kind of style, named like in OpenLayers, plus those that Mapsight adds. */
const COLOR = [
	"color",
	"colorRed",
	"colorGreen",
	"colorBlue",
	"colorAlpha",
	"opacity",
	"minOpacity",
];

const FILL = COLOR;

const STROKE = [
	...COLOR,
	"lineCap",
	"lineDash",
	"lineDashOffset",
	"lineJoin",
	"miterLimit",
	"offset",
	"width",
	"widthOffset",
];

const nested = (name: string, options: string[]) =>
	options.map((option) => `${name}-${option}`);

const PAINT = [...nested("fill", FILL), ...nested("stroke", STROKE)];

const SYMBOL = [
	"declutterMode",
	"displacement",
	"rotateWithView",
	"rotation",
	"scale",
	"snapToPixel",
];

/** Kinds of style that a declaration such as `fill: none` can switch off. */
export const STYLE_KINDS = [
	"circle",
	"fill",
	"icon",
	"regularShape",
	"stroke",
	"text",
];

/** All properties that have an effect in a vector style. */
export const STYLE_PROPERTIES: ReadonlySet<string> = new Set([
	"display",
	"extrusion-height",
	"geometry",
	"image-type",
	"zIndex",
	...STYLE_KINDS,
	...PAINT,
	...["circle", "regularShape", "text"].flatMap((kind) => [
		`${kind}-fill`,
		`${kind}-stroke`,
		...nested(kind, PAINT),
	]),
	...nested("circle", [...SYMBOL, "radius"]),
	...nested("regularShape", [
		...SYMBOL,
		"angle",
		"points",
		"radius",
		"radius2",
	]),
	...nested("icon", [
		...SYMBOL,
		"anchor",
		"anchorOrigin",
		"anchorX",
		"anchorXUnits",
		"anchorY",
		"anchorYUnits",
		"color",
		"crossOrigin",
		"height",
		"image",
		"img",
		"imgSizeX",
		"imgSizeY",
		"offset",
		"offsetOrigin",
		"offsetX",
		"offsetY",
		"opacity",
		"referrerPolicy",
		"size",
		"sizeX",
		"sizeY",
		"src",
		"width",
	]),
	...nested("text", [
		"declutterMode",
		"font",
		"justify",
		"keepUpright",
		"maxAngle",
		"offsetX",
		"offsetY",
		"overflow",
		"padding",
		"placement",
		"repeat",
		"rotateWithView",
		"rotation",
		"scale",
		"text",
		"textAlign",
		"textBaseline",
	]),
]);

const normalize = (name: string) => name.replaceAll("-", "").toLowerCase();

/** The property meant by a CSS-like spelling, for example `text-textAlign` for `text-align`. */
export function findMeantProperty(property: string): string | undefined {
	const name = normalize(property);
	const meant = [...STYLE_PROPERTIES].filter((known) => {
		const segments = known.split("-");
		return [known, segments.at(-1)!].some(
			(candidate) => normalize(candidate) === name,
		);
	});
	return meant.length === 1 ? meant[0] : undefined;
}
