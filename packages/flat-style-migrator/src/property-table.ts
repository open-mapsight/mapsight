/**
 * Single canonical mapping table between Mapsight constructor-style vector
 * style properties (what `declarationToStyle` passes to `ol/style/*`
 * constructors) and canonical OpenLayers flat-style keys (`ol/style/flat.js`).
 *
 * Every component in this package derives from this table:
 * - Stage-1 compile pre-pass & runtime normalizer (flat segments -> constructor keys)
 * - Stage-2 flat-style converter (constructor keys -> flat keys)
 * - PostCSS-SCSS codemod (legacy property names -> canonical names)
 * - OpenLayers flat-style drift checker (table vs. installed `ol/style/flat.js`)
 *
 * Paths are segment arrays matching `mapDeclaration`, which splits property
 * names on `-`.
 */

/** Constructor kinds that `declarationToStyle` can instantiate. */
export type Kind =
	"style" | "fill" | "stroke" | "text" | "icon" | "circle" | "regularShape";

/** A constructor option reachable as a plain leaf. */
export type LeafSpec = {
	/** Constructor option name used by Mapsight runtime (`ol/style/*` Options). */
	key: string;
	/** Canonical OpenLayers flat sub-key below the kind prefix, split on `-`. */
	flat: string[];
	/** Value shape OpenLayers expects for the flat key. */
	type: "number" | "string" | "boolean" | "color" | "number-array" | "size";
};

/** A nested constructor (for example `text` -> `backgroundFill`). */
export type ChildSpec = {
	key: string;
	flat: string[];
	kind: Kind;
};

export type KindSpec = {
	/** Flat-style prefix of this kind at the root (`text-`, `shape-`, ...). */
	flatPrefix: string;
	leaves: LeafSpec[];
	children: ChildSpec[];
};

const leaf = (key: string, flat: string, type: LeafSpec["type"]): LeafSpec => ({
	key,
	flat: flat.split("-"),
	type,
});

const child = (key: string, flat: string, kind: Kind): ChildSpec => ({
	key,
	flat: flat.split("-"),
	kind,
});

const STROKE_LEAVES: LeafSpec[] = [
	leaf("color", "color", "color"),
	leaf("width", "width", "number"),
	leaf("lineCap", "line-cap", "string"),
	leaf("lineJoin", "line-join", "string"),
	leaf("lineDash", "line-dash", "number-array"),
	leaf("lineDashOffset", "line-dash-offset", "number"),
	leaf("miterLimit", "miter-limit", "number"),
	leaf("offset", "offset", "number"),
];

export const KINDS: Record<Kind, KindSpec> = {
	style: {
		flatPrefix: "",
		leaves: [leaf("zIndex", "z-index", "number")],
		children: [
			child("fill", "fill", "fill"),
			child("stroke", "stroke", "stroke"),
			child("text", "text", "text"),
			child("icon", "icon", "icon"),
			child("circle", "circle", "circle"),
			// Mapsight constructor map calls it `regularShape`; flat style uses `shape-`.
			child("regularShape", "shape", "regularShape"),
		],
	},
	fill: {
		flatPrefix: "fill-",
		leaves: [leaf("color", "color", "color")],
		children: [],
	},
	stroke: {
		flatPrefix: "stroke-",
		leaves: STROKE_LEAVES,
		children: [],
	},
	text: {
		flatPrefix: "text-",
		leaves: [
			leaf("text", "value", "string"),
			leaf("font", "font", "string"),
			leaf("maxAngle", "max-angle", "number"),
			leaf("offsetX", "offset-x", "number"),
			leaf("offsetY", "offset-y", "number"),
			leaf("overflow", "overflow", "boolean"),
			leaf("placement", "placement", "string"),
			leaf("repeat", "repeat", "number"),
			leaf("scale", "scale", "size"),
			leaf("rotateWithView", "rotate-with-view", "boolean"),
			leaf("keepUpright", "keep-upright", "boolean"),
			leaf("rotation", "rotation", "number"),
			leaf("textAlign", "align", "string"),
			leaf("justify", "justify", "string"),
			leaf("textBaseline", "baseline", "string"),
			leaf("padding", "padding", "number-array"),
			leaf("declutterMode", "declutter-mode", "string"),
		],
		children: [
			child("fill", "fill", "fill"),
			child("stroke", "stroke", "stroke"),
			child("backgroundFill", "background-fill", "fill"),
			child("backgroundStroke", "background-stroke", "stroke"),
		],
	},
	icon: {
		flatPrefix: "icon-",
		leaves: [
			leaf("src", "src", "string"),
			leaf("anchor", "anchor", "number-array"),
			leaf("anchorOrigin", "anchor-origin", "string"),
			leaf("anchorXUnits", "anchor-x-units", "string"),
			leaf("anchorYUnits", "anchor-y-units", "string"),
			leaf("color", "color", "color"),
			leaf("crossOrigin", "cross-origin", "string"),
			leaf("offset", "offset", "size"),
			leaf("displacement", "displacement", "number-array"),
			leaf("offsetOrigin", "offset-origin", "string"),
			leaf("opacity", "opacity", "number"),
			leaf("scale", "scale", "size"),
			leaf("width", "width", "number"),
			leaf("height", "height", "number"),
			leaf("rotation", "rotation", "number"),
			leaf("rotateWithView", "rotate-with-view", "boolean"),
			leaf("size", "size", "size"),
			leaf("declutterMode", "declutter-mode", "string"),
		],
		children: [],
	},
	circle: {
		flatPrefix: "circle-",
		leaves: [
			leaf("radius", "radius", "number"),
			leaf("displacement", "displacement", "number-array"),
			leaf("scale", "scale", "size"),
			leaf("rotation", "rotation", "number"),
			leaf("rotateWithView", "rotate-with-view", "boolean"),
			leaf("declutterMode", "declutter-mode", "string"),
		],
		children: [
			child("fill", "fill", "fill"),
			child("stroke", "stroke", "stroke"),
		],
	},
	regularShape: {
		flatPrefix: "shape-",
		leaves: [
			leaf("points", "points", "number"),
			leaf("radius", "radius", "number"),
			leaf("radius2", "radius2", "number"),
			leaf("angle", "angle", "number"),
			leaf("displacement", "displacement", "number-array"),
			leaf("rotation", "rotation", "number"),
			leaf("rotateWithView", "rotate-with-view", "boolean"),
			leaf("scale", "scale", "size"),
			leaf("declutterMode", "declutter-mode", "string"),
		],
		children: [
			child("fill", "fill", "fill"),
			child("stroke", "stroke", "stroke"),
		],
	},
};

/** Image kinds selectable through Mapsight `image-type`. */
export const IMAGE_KINDS = ["icon", "circle", "regularShape"] as const;

/**
 * Mapsight constructor-space keys handled outside plain OpenLayers constructor
 * options (switch cases or Mapsight-only code paths).
 */
export type LegacyKeyKind =
	/** X/Y halves merged into one OpenLayers array option. Lossy to merge statically. */
	| "pair"
	/** Mapsight paint/color extensions composed into color or width at runtime. */
	| "composed"
	/** Accepted by Mapsight but ignored by current OpenLayers constructors. */
	| "inert"
	/** Mapsight-only control properties with no flat-style equivalent. */
	| "mapsight-only";

export type LegacyKeySpec = {
	kinds: Kind[] | "root";
	key: string;
	classification: LegacyKeyKind;
	/** For pairs: the OpenLayers option and component index. */
	pair?: {flatKey: string; option: string; index: 0 | 1; partner: string};
	note: string;
};

export const LEGACY_KEYS: LegacyKeySpec[] = [
	{
		kinds: ["icon"],
		key: "sizeX",
		classification: "pair",
		pair: {
			flatKey: "icon-size",
			option: "size",
			index: 0,
			partner: "sizeY",
		},
		note: "Mapsight defaults the missing half to 0, OpenLayers expects both halves.",
	},
	{
		kinds: ["icon"],
		key: "sizeY",
		classification: "pair",
		pair: {
			flatKey: "icon-size",
			option: "size",
			index: 1,
			partner: "sizeX",
		},
		note: "Mapsight defaults the missing half to 0, OpenLayers expects both halves.",
	},
	{
		kinds: ["icon"],
		key: "anchorX",
		classification: "pair",
		pair: {
			flatKey: "icon-anchor",
			option: "anchor",
			index: 0,
			partner: "anchorY",
		},
		note: "Also derives icon-anchor-x-units from a `px` suffix; the missing half defaults to 0 (not OpenLayers' 0.5).",
	},
	{
		kinds: ["icon"],
		key: "anchorY",
		classification: "pair",
		pair: {
			flatKey: "icon-anchor",
			option: "anchor",
			index: 1,
			partner: "anchorX",
		},
		note: "Also derives icon-anchor-y-units from a `px` suffix; the missing half defaults to 0 (not OpenLayers' 0.5).",
	},
	{
		kinds: ["icon"],
		key: "offsetX",
		classification: "pair",
		pair: {
			flatKey: "icon-offset",
			option: "offset",
			index: 0,
			partner: "offsetY",
		},
		note: "For icons the halves form the sprite offset array; the missing half defaults to 0.",
	},
	{
		kinds: ["icon"],
		key: "offsetY",
		classification: "pair",
		pair: {
			flatKey: "icon-offset",
			option: "offset",
			index: 1,
			partner: "offsetX",
		},
		note: "For icons the halves form the sprite offset array; the missing half defaults to 0.",
	},
	{
		kinds: ["icon"],
		key: "imgSizeX",
		classification: "inert",
		note: "`imgSize` is not an OpenLayers 10 Icon option; the value is ignored.",
	},
	{
		kinds: ["icon"],
		key: "imgSizeY",
		classification: "inert",
		note: "`imgSize` is not an OpenLayers 10 Icon option; the value is ignored.",
	},
	{
		kinds: ["icon", "circle", "regularShape"],
		key: "snapToPixel",
		classification: "inert",
		note: "`snapToPixel` was removed from OpenLayers image styles; the value is ignored.",
	},
	...(["colorRed", "colorGreen", "colorBlue", "colorAlpha"] as const).map(
		(key): LegacyKeySpec => ({
			kinds: ["fill", "stroke"],
			key,
			classification: "composed",
			note: "Mapsight color channel; composed into an RGBA color array.",
		}),
	),
	{
		kinds: ["fill", "stroke"],
		key: "opacity",
		classification: "composed",
		note: "Mapsight paint opacity; multiplied into the color alpha.",
	},
	{
		kinds: ["fill", "stroke"],
		key: "minOpacity",
		classification: "composed",
		note: "Mapsight lower bound for the color alpha, applied after opacity.",
	},
	{
		kinds: ["stroke"],
		key: "widthOffset",
		classification: "composed",
		note: "Mapsight stroke width offset, added to the resolved width.",
	},
	{
		kinds: "root",
		key: "image",
		classification: "mapsight-only",
		note: "`image-type` selects the point symbolizer; flat styles infer it from the prefix.",
	},
	{
		kinds: "root",
		key: "geometry",
		classification: "mapsight-only",
		note: "Mapsight derived geometries (vertices, extrusion, ...).",
	},
	{
		kinds: "root",
		key: "display",
		classification: "mapsight-only",
		note: "`display: none` drops the style group.",
	},
	{
		kinds: "root",
		key: "extrusion",
		classification: "mapsight-only",
		note: "`extrusion-height` for pseudo-3D derived geometries.",
	},
];

export type CanonicalFlatKeyEntry = {
	flatKey: string;
	constructorPath: string[];
	type: LeafSpec["type"];
};

export type PrefixCollision = {
	leaf: string;
	branch: string;
};

export function legacyKeySpec(
	kind: Kind | "root",
	key: string,
): LegacyKeySpec | undefined {
	return LEGACY_KEYS.find(
		(spec) =>
			spec.key === key &&
			(spec.kinds === "root"
				? kind === "root" || kind === "style"
				: spec.kinds.includes(kind as Kind)),
	);
}

/** Every canonical flat key the table can express, with its constructor path. */
export function canonicalFlatKeys(): CanonicalFlatKeyEntry[] {
	const result: CanonicalFlatKeyEntry[] = [];
	const walk = (
		kind: Kind,
		flatPrefix: string[],
		constructorPath: string[],
	) => {
		const spec = KINDS[kind];
		for (const leafSpec of spec.leaves) {
			result.push({
				flatKey: [...flatPrefix, ...leafSpec.flat].join("-"),
				constructorPath: [...constructorPath, leafSpec.key],
				type: leafSpec.type,
			});
		}
		for (const childSpec of spec.children) {
			walk(
				childSpec.kind,
				[...flatPrefix, ...childSpec.flat],
				[...constructorPath, childSpec.key],
			);
		}
	};
	walk("style", [], []);
	return result;
}

/**
 * Resolve a canonical flat key (`text-background-fill-color`) to its
 * constructor path (`text.backgroundFill.color`). Returns null when the table
 * cannot express it.
 */
export function flatKeyToConstructorPath(
	flatKey: string,
): CanonicalFlatKeyEntry | null {
	return (
		canonicalFlatKeys().find((entry) => entry.flatKey === flatKey) ?? null
	);
}

/**
 * Pairs of canonical flat keys where one key is a `-` prefix of another
 * (`stroke-line-dash` / `stroke-line-dash-offset`). The compiler's
 * `mapDeclaration` turns the shorter key into a leaf and the longer one into
 * a branch below the same node, so one can overwrite the other.
 */
export function prefixCollisions(flatKeys: string[]): PrefixCollision[] {
	const sorted = [...new Set(flatKeys)].sort();
	const collisions: PrefixCollision[] = [];
	for (const a of sorted) {
		for (const b of sorted) {
			if (a !== b && b.startsWith(`${a}-`)) {
				collisions.push({leaf: a, branch: b});
			}
		}
	}
	return collisions;
}
