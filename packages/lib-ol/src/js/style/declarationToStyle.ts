import {asArray} from "ol/color";
import LRUCache from "ol/structs/LRUCache";
import type Image from "ol/style/Image";
import type Style from "ol/style/Style";

import type {
	BoolishStyleValue,
	RootStyleDeclaration,
	StyleDeclaration,
	UnitStyleValue,
} from "../index";

type RuntimeStyleValue =
	string | number | boolean | Array<string | number> | null;

type RuntimeStyleValues = Record<string, {value: RuntimeStyleValue}>;

type NormalizedStyleOptions = {
	[styleKey: string]:
		| number
		| boolean
		| string
		| Style
		| Array<string | number>
		| null
		| undefined;
} & {
	image?: Image | null;
	anchor?: Array<number>;
	size?: Array<number>;
	imgSize?: Array<number>;
	offset?: number | [number, number];
	displacement?: [number, number];
	padding?: [number, number, number, number];
	scale?: number | [number, number];
	color?: [number, number, number, number];
	lineDash?: Array<number>;
};

const IMAGE_TYPES = ["image", "icon", "circle", "regularShape"];
const NONE_ABLE_PROPS = ["fill", "stroke", "src"];

function hasIconSource(style: NormalizedStyleOptions): boolean {
	const src = style.src;
	return typeof src === "string" && src.length > 0;
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNoneShorthand(declaration: object): boolean {
	if (!("value" in declaration)) {
		return false;
	}
	const value = (declaration as {value?: unknown}).value;
	return value === "none" || value === "unset";
}

function isNestedValueDeclaration(value: unknown): boolean {
	return (
		typeof value === "object" &&
		value !== null &&
		Object.getPrototypeOf(value) === Object.prototype &&
		"value" in value
	);
}

const unitFromAnchorValue = (a?: string | null) =>
	a && typeof a === "string" && a.indexOf("px") > -1 ? "pixels" : "fraction";
const boolishValue = (a?: BoolishStyleValue) =>
	a === true || a === 1 || a === "1" || a === "true";
const parseNumber = (a?: unknown): number | undefined => {
	if (typeof a === "number") {
		return Number.isFinite(a) ? a : undefined;
	}
	if (typeof a === "string") {
		const parsed = parseFloat(a);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};
const numberValue = (a?: unknown) => parseNumber(a) ?? 0;
const intValue = (a?: unknown) => {
	const parsed = parseNumber(a);
	return parsed !== undefined ? Math.trunc(parsed) : 0;
};
const parseNumberArray = (
	a?: unknown,
	options?: {allowEmptyArray?: boolean},
): Array<number> | undefined => {
	let parts: Array<unknown>;
	if (Array.isArray(a)) {
		if (a.length === 0) {
			return options?.allowEmptyArray ? [] : undefined;
		}
		parts = a;
	} else if (typeof a === "string") {
		const trimmed = a.trim();
		if (trimmed.length === 0) {
			return undefined;
		}
		parts = trimmed.split(/[\s,]+/);
	} else if (typeof a === "number") {
		const parsed = parseNumber(a);
		return parsed !== undefined ? [parsed] : undefined;
	} else {
		return undefined;
	}

	const numbers: Array<number> = [];
	for (const part of parts) {
		const parsed = parseNumber(part);
		if (parsed === undefined) {
			return undefined;
		}
		numbers.push(parsed);
	}

	return numbers;
};
const parseNumberPair = (a?: unknown): [number, number] | undefined => {
	const parsed = parseNumberArray(a);
	return parsed && parsed.length === 2 ? [parsed[0]!, parsed[1]!] : undefined;
};
const parsePadding = (
	a?: unknown,
): [number, number, number, number] | undefined => {
	const parsed = parseNumberArray(a);
	if (!parsed) {
		return undefined;
	}
	switch (parsed.length) {
		case 1:
			return [parsed[0]!, parsed[0]!, parsed[0]!, parsed[0]!];
		case 2:
			return [parsed[0]!, parsed[1]!, parsed[0]!, parsed[1]!];
		case 3:
			return [parsed[0]!, parsed[1]!, parsed[2]!, parsed[1]!];
		case 4:
			return [parsed[0]!, parsed[1]!, parsed[2]!, parsed[3]!];
		default:
			return undefined;
	}
};
const parseScale = (a?: unknown): number | [number, number] | undefined => {
	if (Array.isArray(a)) {
		return parseNumberPair(a);
	}
	if (typeof a === "string") {
		const trimmed = a.trim();
		if (trimmed.length === 0) {
			return undefined;
		}
		if (/[\s,]/.test(trimmed)) {
			return parseNumberPair(trimmed);
		}
		return parseNumber(trimmed);
	}
	return parseNumber(a);
};

/** Width the OpenLayers canvas renderer uses for a stroke without one. */
const DEFAULT_STROKE_WIDTH = 1;

const HASH_STRING_DELIMITER = "|";
export const DEFAULT_CACHE_SIZE = 100;

let defaultCache: null | LRUCache<Style | null> = null;

function getDefaultCache() {
	if (defaultCache === null) {
		defaultCache = new LRUCache(DEFAULT_CACHE_SIZE);
	}
	return defaultCache;
}

function applyPaintOpacity(style: NormalizedStyleOptions) {
	const opacity = style.opacity;
	if (opacity === undefined) {
		return;
	}

	delete style.opacity;

	const parsedOpacity = parseNumber(opacity);
	if (parsedOpacity === undefined) {
		return;
	}

	const color = Array.isArray(style.color)
		? [...style.color]
		: [...asArray(String(style.color ?? "#000"))];
	color[3] = (color[3] ?? 1) * parsedOpacity;
	style.color = color as [number, number, number, number];
}

/**
 * Raise the effective paint alpha to at least `minOpacity`, after `opacity` was applied.
 * Unlike `opacity`, this can reveal a transparent color while keeping its RGB channels.
 */
function applyPaintMinOpacity(style: NormalizedStyleOptions) {
	const minOpacity = style.minOpacity;
	if (minOpacity === undefined) {
		return;
	}

	delete style.minOpacity;

	const parsedMinOpacity = parseNumber(minOpacity);
	if (
		parsedMinOpacity === undefined ||
		style.color === undefined ||
		style.color === null
	) {
		return;
	}

	const color = Array.isArray(style.color)
		? [...style.color]
		: [...asArray(String(style.color))];
	color[3] = Math.max(color[3] ?? 1, Math.min(1, parsedMinOpacity));
	style.color = color as [number, number, number, number];
}

/** Add `widthOffset` to the resolved stroke width, e.g. to widen any data-driven width. */
function applyStrokeWidthOffset(style: NormalizedStyleOptions) {
	const widthOffset = style.widthOffset;
	if (widthOffset === undefined) {
		return;
	}

	delete style.widthOffset;

	const parsedWidthOffset = parseNumber(widthOffset);
	if (parsedWidthOffset === undefined) {
		return;
	}

	const width = parseNumber(style.width) ?? DEFAULT_STROKE_WIDTH;
	style.width = Math.max(0, width + parsedWidthOffset);
}

function _declarationToStyle(
	constructorsMap: Record<string, unknown>,
	declaration: Readonly<RootStyleDeclaration | StyleDeclaration>,
	type: string,
	cache: LRUCache<Style | null>,
	root = true,
): Style | null {
	const style: NormalizedStyleOptions = {};

	if (root) {
		const rootDeclaration = declaration as Readonly<RootStyleDeclaration>;

		if (rootDeclaration.display?.value === "none") {
			return null;
		}

		// image is the base for icon, circle and regular shape. image only has image-type: *; any other options
		// will be in either of the above. e.g. icon-src: ...;
		if (rootDeclaration.image) {
			const imageType = rootDeclaration.image.type.value;
			if (imageType) {
				if (rootDeclaration[imageType]) {
					// FIXME: converting `Style` to `Image`
					const image = declarationToStyle(
						constructorsMap,
						rootDeclaration[
							imageType
						] as Readonly<StyleDeclaration>,
						imageType,
						undefined,
						cache,
						false,
					) as Image | null;
					if (image) {
						style.image = image;
					}
				}
			} else {
				console.error("Image type unknown", imageType, rootDeclaration);
			}
		}
	}

	Object.keys(declaration).forEach((key) => {
		if (IMAGE_TYPES.indexOf(key) > -1) {
			return;
		}

		const values = declaration as Readonly<RuntimeStyleValues>;
		const declarationValue = values[key];
		if (typeof declarationValue !== "object" || declarationValue === null) {
			return;
		}

		const declarationValueValue =
			"value" in declarationValue &&
			!isNestedValueDeclaration(declarationValue.value)
				? declarationValue.value
				: undefined;

		if (declarationValueValue === undefined) {
			if (key in constructorsMap) {
				try {
					style[key] = declarationToStyle(
						constructorsMap,
						declarationValue as Readonly<StyleDeclaration>,
						key,
						undefined,
						cache,
						false,
					);
				} catch (e) {
					console.error("Style error", e);
				}
			}

			return;
		}

		if (
			declarationValueValue === "unset" ||
			(declarationValueValue === "none" &&
				NONE_ABLE_PROPS.indexOf(key) > -1)
		) {
			delete style[key];
			return;
		}

		switch (key) {
			// booleans
			case "snapToPixel":
				style.snapToPixel = boolishValue(
					declarationValueValue as BoolishStyleValue,
				);
				break;

			case "rotateWithView":
				style.rotateWithView = boolishValue(
					declarationValueValue as BoolishStyleValue,
				);
				break;

			// allow space separated double value (x and y)
			//case 'size':
			//	style.size = declarationValueValue ? declarationValueValue.split(' ').map(part => parseFloat(part)) : style.size;
			//	break;

			case "points":
			case "radius":
			case "radius2":
			case "angle":
			case "rotation":
			case "opacity":
			case "width":
			case "height":
			case "zIndex":
			case "lineDashOffset":
			case "miterLimit":
			case "maxAngle":
			case "repeat": {
				const parsed = parseNumber(declarationValueValue);
				if (parsed !== undefined) {
					style[key] = parsed;
				}
				break;
			}

			case "scale": {
				const parsed = parseScale(declarationValueValue);
				if (parsed !== undefined) {
					style.scale = parsed;
				}
				break;
			}

			case "displacement": {
				const parsed = parseNumberPair(declarationValueValue);
				if (parsed !== undefined) {
					style.displacement = parsed;
				}
				break;
			}

			case "padding": {
				const parsed = parsePadding(declarationValueValue);
				if (parsed !== undefined) {
					style.padding = parsed;
				}
				break;
			}

			case "offset": {
				if (type === "stroke") {
					const parsed = parseNumber(declarationValueValue);
					if (parsed !== undefined) {
						style.offset = parsed;
					}
				} else {
					const parsed = parseNumberPair(declarationValueValue);
					if (parsed !== undefined) {
						style.offset = parsed;
					}
				}
				break;
			}

			case "sizeX":
				style.size = style.size || [0, 0];
				style.size[0] = numberValue(declarationValueValue);
				break;

			case "sizeY":
				style.size = style.size || [0, 0];
				style.size[1] = numberValue(declarationValueValue);
				break;

			// allow space separated double value (x and y)
			//case 'imgSize':
			//	style.imgSize = declarationValueValue ? declarationValueValue.split(' ').map(part => parseFloat(part)) : style.imgSize;
			//	break;

			case "imgSizeX":
				style.imgSize = style.imgSize || [0, 0];
				style.imgSize[0] = numberValue(declarationValueValue);
				break;

			case "imgSizeY":
				style.imgSize = style.imgSize || [0, 0];
				style.imgSize[1] = numberValue(declarationValueValue);
				break;

			case "anchorX":
				style.anchor = style.anchor || [0, 0];
				style.anchor[0] = numberValue(declarationValueValue);
				style.anchorXUnits = unitFromAnchorValue(
					declarationValueValue as UnitStyleValue,
				);
				break;

			case "anchorY":
				style.anchor = style.anchor || [0, 0];
				style.anchor[1] = numberValue(declarationValueValue);
				style.anchorYUnits = unitFromAnchorValue(
					declarationValueValue as UnitStyleValue,
				);
				break;

			// can be directly (offsetX in ol.style.Text or offset array in ol.style.Icon)
			case "offsetX": {
				const offset: [number, number] = Array.isArray(style.offset)
					? style.offset
					: [0, 0];
				offset[0] = numberValue(declarationValueValue);
				style.offset = offset;
				style.offsetX = offset[0];
				break;
			}

			// can be directly (offsetY in ol.style.Text or offset array in ol.style.Icon)
			case "offsetY": {
				const offset: [number, number] = Array.isArray(style.offset)
					? style.offset
					: [0, 0];
				offset[1] = numberValue(declarationValueValue);
				style.offset = offset;
				style.offsetY = offset[1];
				break;
			}

			case "colorRed":
				style.color = style.color || [0, 0, 0, 1];
				style.color[0] = intValue(declarationValueValue);
				break;

			case "colorGreen":
				style.color = style.color || [0, 0, 0, 1];
				style.color[1] = intValue(declarationValueValue);
				break;

			case "colorBlue":
				style.color = style.color || [0, 0, 0, 1];
				style.color[2] = intValue(declarationValueValue);
				break;

			case "colorAlpha":
				style.color = style.color || [0, 0, 0, 1];
				style.color[3] = numberValue(declarationValueValue);
				break;

			case "lineDash": {
				const parsed = parseNumberArray(declarationValueValue, {
					allowEmptyArray: true,
				});
				if (parsed !== undefined) {
					style.lineDash = parsed;
				}
				break;
			}

			default:
				style[key] = declarationValueValue;
		}
	});

	if (type === "fill" || type === "stroke") {
		applyPaintOpacity(style);
		applyPaintMinOpacity(style);
	}

	if (type === "stroke") {
		applyStrokeWidthOffset(style);
	}

	if (
		type === "icon" &&
		(isNoneShorthand(declaration) ||
			(!hasIconSource(style) && !style.image))
	) {
		return null;
	}

	if (
		type === "circle" &&
		(isNoneShorthand(declaration) ||
			!isNonNegativeFiniteNumber(style.radius))
	) {
		return null;
	}

	if (
		type === "regularShape" &&
		(isNoneShorthand(declaration) ||
			!isPositiveFiniteNumber(style.points) ||
			!isNonNegativeFiniteNumber(style.radius))
	) {
		return null;
	}

	const StyleCtor = constructorsMap[type] as
		(new (style: NormalizedStyleOptions) => Style) | undefined;
	return StyleCtor ? new StyleCtor(style) : null;
}

export default function declarationToStyle<StyleKey extends string = string>(
	constructorsMap: Record<StyleKey, unknown>,
	declaration: Readonly<RootStyleDeclaration | StyleDeclaration>,
	type: StyleKey,
	hash?: string,
	cache: LRUCache<Style | null> = getDefaultCache(),
	root = true,
): null | Style {
	if (!constructorsMap[type]) {
		console.error("Style unknown", type, declaration);
		return null;
	}

	const cacheHash =
		type + HASH_STRING_DELIMITER + (hash || JSON.stringify(declaration));
	if (!cache.containsKey(cacheHash)) {
		cache.set(
			cacheHash,
			_declarationToStyle(
				constructorsMap,
				declaration,
				type,
				cache,
				root,
			),
		);
	}

	return cache.get(cacheHash);
}
