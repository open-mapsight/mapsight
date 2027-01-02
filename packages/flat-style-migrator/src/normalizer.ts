/**
 * Pure runtime normalizer between Mapsight vector-style declarations and
 * canonical OpenLayers flat-style properties.
 *
 * 1. `normalizeDeclaration` (Stage 1, drop-in): accepts declaration trees that
 *    mix legacy constructor-style keys (`text.offsetX`) and canonical flat
 *    segments as split by the compiler (`text.offset.x`), and returns a tree
 *    the unmodified `declarationToStyle` understands. Legacy trees are
 *    returned by reference (same object), so existing styles keep their exact
 *    behavior and cache identity.
 *
 * 2. `toFlatStyle` (Stage 2 preview): converts a resolved Mapsight declaration
 *    into a canonical OpenLayers `FlatStyle` literal, reproducing Mapsight's
 *    runtime semantics (paint opacity, minOpacity, widthOffset, X/Y pairs,
 *    anchor units, padding/scale/displacement/offset parsing, `none`/`unset`)
 *    and reporting every conversion that cannot be expressed faithfully.
 *
 * Neither function guesses: anything ambiguous is left untouched and reported
 * as a diagnostic.
 */
import {asArray} from "ol/color.js";

import {
	IMAGE_KINDS,
	KINDS,
	type Kind,
	type LeafSpec,
	legacyKeySpec,
} from "./property-table.ts";

export type DeclarationLeaf = {value: unknown};
export type DeclarationNode = {[key: string]: unknown};

export type DiagnosticCode =
	/** Two spellings of the same option in one node; the later key won. */
	| "alias-conflict"
	/** Lower-case legacy alias that the runtime silently ignores (e.g. `offsetx`). */
	| "inert-alias"
	/** Key unknown to the table and to OpenLayers constructor options. */
	| "unknown-key"
	/** Flat segments below a known prefix that do not form a known key. */
	| "unknown-flat-segment"
	/** A canonical X/Y pair value that could not be parsed into two numbers. */
	| "unparsable-pair"
	/** Mapsight extension composed into a flat color/width value. */
	| "composed"
	/** X/Y halves merged into one flat array (exact at runtime). */
	| "pair-merged"
	/** Value accepted by Mapsight but ignored by OpenLayers; dropped from the flat style. */
	| "inert-dropped"
	/** Image symbolizer declared without the `image-type` that activates it. */
	| "inactive-image"
	/** Mapsight-only feature without a flat-style equivalent. */
	| "mapsight-only"
	/** Value shape that OpenLayers flat parser would reject or read differently. */
	| "type-mismatch";

export type Diagnostic = {
	code: DiagnosticCode;
	/** `lossy`: the flat output cannot reproduce the Mapsight rendering. */
	severity: "info" | "warning" | "lossy";
	path: string;
	message: string;
};

type Sink = (diagnostic: Diagnostic) => void;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isLeaf = (value: unknown): value is DeclarationLeaf =>
	isObject(value) && "value" in value;

/**
 * Canonical `text-value` compiles to `text.value = {value: ...}`, which collides
 * with the `{value}` leaf marker of compiled declarations. A text node whose
 * `value` entry is itself a leaf object is a branch, not a leaf.
 */
const isTextValueBranch = (value: unknown): value is Record<string, unknown> =>
	isObject(value) && isObject(value.value) && "value" in value.value;

// ---------------------------------------------------------------------------
// Stage 1: flat segments -> constructor keys
// ---------------------------------------------------------------------------

type TrieNode = {
	/** Constructor leaf reached at this segment. */
	leaf?: LeafSpec;
	/** Constructor child reached at this segment. */
	child?: {key: string; kind: Kind};
	next: Map<string, TrieNode>;
};

const trieCache = new Map<Kind, TrieNode>();

/** Flat-segment trie for one kind, holding only entries that differ from the constructor key. */
function flatTrie(kind: Kind): TrieNode {
	const cached = trieCache.get(kind);
	if (cached) {
		return cached;
	}
	const root: TrieNode = {next: new Map()};
	const insert = (segments: string[], target: Omit<TrieNode, "next">) => {
		let node = root;
		for (const segment of segments) {
			let next = node.next.get(segment);
			if (!next) {
				next = {next: new Map()};
				node.next.set(segment, next);
			}
			node = next;
		}
		Object.assign(node, target);
	};
	const spec = KINDS[kind];
	for (const leafSpec of spec.leaves) {
		if (leafSpec.flat.join("-") !== leafSpec.key) {
			insert(leafSpec.flat, {leaf: leafSpec});
		}
	}
	for (const childSpec of spec.children) {
		if (childSpec.flat.join("-") !== childSpec.key) {
			insert(childSpec.flat, {
				child: {key: childSpec.key, kind: childSpec.kind},
			});
		}
	}
	trieCache.set(kind, root);
	return root;
}

const childKind = (kind: Kind, key: string): Kind | undefined =>
	KINDS[kind].children.find((spec) => spec.key === key)?.kind;

/** Lower-case spellings the runtime ignores, keyed by kind: `offsetx` -> `offsetX`. */
function inertAliasTarget(kind: Kind, key: string): string | undefined {
	if (key !== key.toLowerCase()) {
		return undefined;
	}
	const candidates = [
		...KINDS[kind].leaves.map((spec) => spec.key),
		...KINDS[kind].children.map((spec) => spec.key),
		"sizeX",
		"sizeY",
		"anchorX",
		"anchorY",
		"offsetX",
		"offsetY",
		"imgSizeX",
		"imgSizeY",
		"snapToPixel",
		"minOpacity",
		"widthOffset",
		"colorRed",
		"colorGreen",
		"colorBlue",
		"colorAlpha",
	];
	return candidates.find(
		(candidate) => candidate !== key && candidate.toLowerCase() === key,
	);
}

const PAIR_KEYS: Record<string, [string, string]> = {
	size: ["sizeX", "sizeY"],
	anchor: ["anchorX", "anchorY"],
	offset: ["offsetX", "offsetY"],
};

/** Parse `"24 32"`, `"24, 32"`, `"[24, 32]"`, `[24, 32]` into two components. */
export function parsePair(value: unknown): [unknown, unknown] | null {
	if (Array.isArray(value)) {
		return value.length === 2 ? [value[0], value[1]] : null;
	}
	if (typeof value !== "string") {
		return null;
	}
	const parts = value
		.trim()
		.replace(/^\[(.*)\]$/, "$1")
		.split(/\s*,\s*|\s+/)
		.filter((part) => part.length > 0);
	if (
		parts.length !== 2 ||
		parts.some((part) => !/^-?(\d+\.?\d*|\.\d+)(px)?$/.test(part))
	) {
		return null;
	}
	return [parts[0], parts[1]];
}

type Match = {
	leaf?: LeafSpec;
	child?: {key: string; kind: Kind};
	value: unknown;
};

function collectFlat(
	node: TrieNode,
	value: unknown,
	path: string,
	matches: Match[],
	sink: Sink | undefined,
): unknown {
	if (node.child) {
		matches.push({child: node.child, value});
		return undefined;
	}
	if (node.leaf && isLeaf(value)) {
		const {value: leafValue, ...rest} = value;
		matches.push({
			leaf: node.leaf,
			value: Object.keys(rest).length === 0 ? value : {value: leafValue},
		});
		// A leaf that also carries branch keys (`line.dash` + `line.dash.offset`).
		return Object.keys(rest).length === 0
			? undefined
			: collectRest(node, rest, path, matches, sink);
	}
	if (!isObject(value) || isLeaf(value)) {
		sink?.({
			code: "unknown-flat-segment",
			severity: "warning",
			path,
			message: `Incomplete flat property "${path}" was left unchanged.`,
		});
		return value;
	}
	return collectRest(node, value, path, matches, sink);
}

function collectRest(
	node: TrieNode,
	value: Record<string, unknown>,
	path: string,
	matches: Match[],
	sink: Sink | undefined,
): Record<string, unknown> | undefined {
	let remainder: Record<string, unknown> | undefined;
	for (const [segment, inner] of Object.entries(value)) {
		const next = node.next.get(segment);
		const innerPath = `${path}-${segment}`;
		if (!next) {
			sink?.({
				code: "unknown-flat-segment",
				severity: "warning",
				path: innerPath,
				message: `Unknown flat property "${innerPath}" was left unchanged.`,
			});
			remainder ??= {};
			remainder[segment] = inner;
			continue;
		}
		const rest = collectFlat(next, inner, innerPath, matches, sink);
		if (rest !== undefined) {
			remainder ??= {};
			remainder[segment] = rest;
		}
	}
	return remainder;
}

function setWithConflict(
	target: Record<string, unknown>,
	key: string,
	value: unknown,
	path: string,
	sink: Sink | undefined,
): void {
	if (key in target) {
		sink?.({
			code: "alias-conflict",
			severity: "warning",
			path,
			message: `"${path}" is declared under two spellings; the later declaration wins.`,
		});
		delete target[key];
	}
	target[key] = value;
}

function normalizeNode(
	node: Record<string, unknown>,
	kind: Kind,
	path: string,
	sink: Sink | undefined,
): Record<string, unknown> {
	const trie = flatTrie(kind);
	let result: Record<string, unknown> | undefined;
	const entries = Object.entries(node);

	const ensureResult = (upTo: number) => {
		if (!result) {
			result = {};
			for (let i = 0; i < upTo; i++) {
				const [key, value] = entries[i]!;
				result[key] = value;
			}
		}
		return result;
	};

	for (let index = 0; index < entries.length; index++) {
		const [key, value] = entries[index]!;
		const keyPath = path ? `${path}-${key}` : key;

		// 1. Canonical flat segments that differ from the constructor key
		let plain: unknown = value;
		const trieNode = trie.next.get(key);
		const terminal = trieNode && (trieNode.leaf || trieNode.child);
		if (
			trieNode &&
			(terminal || !isLeaf(value) || Object.keys(value).length > 1)
		) {
			let branchPart: unknown = value;
			plain = undefined;
			if (!terminal && isLeaf(value)) {
				const {value: leafValue, ...rest} = value;
				plain = {value: leafValue};
				branchPart = rest;
			}
			const matches: Match[] = [];
			const remainder = collectFlat(
				trieNode,
				branchPart,
				keyPath,
				matches,
				sink,
			);
			const target = ensureResult(index);
			for (const match of matches) {
				if (match.leaf) {
					setWithConflict(
						target,
						match.leaf.key,
						match.value,
						keyPath,
						sink,
					);
				} else if (match.child) {
					const normalizedChild =
						isObject(match.value) && !isLeaf(match.value)
							? normalizeNode(
									match.value,
									match.child.kind,
									keyPath,
									sink,
								)
							: match.value;
					setWithConflict(
						target,
						match.child.key,
						normalizedChild,
						keyPath,
						sink,
					);
				}
			}
			if (remainder !== undefined && plain === undefined) {
				target[key] = remainder;
				continue;
			}
			if (plain === undefined) {
				continue;
			}
			if (
				remainder !== undefined &&
				isObject(remainder) &&
				isObject(plain)
			) {
				plain = {...plain, ...remainder};
			}
		}
		const leafValue = plain;

		// 2. Kind-specific pair values (`icon-size: 24 32`)
		if (kind === "icon" && key in PAIR_KEYS && isLeaf(leafValue)) {
			const [xKey, yKey] = PAIR_KEYS[key]!;
			const pair = parsePair(leafValue.value);
			if (pair) {
				const target = ensureResult(index);
				setWithConflict(
					target,
					xKey,
					{value: pair[0]},
					`${keyPath}-x`,
					sink,
				);
				setWithConflict(
					target,
					yKey,
					{value: pair[1]},
					`${keyPath}-y`,
					sink,
				);
				continue;
			}
			if (leafValue.value !== "none" && leafValue.value !== "unset") {
				sink?.({
					code: "unparsable-pair",
					severity: "warning",
					path: keyPath,
					message: `"${keyPath}" expects two numbers ("x y"); value left unchanged.`,
				});
			}
		}

		// 3. `image-type: shape` -> `regularShape`
		if (
			kind === "style" &&
			key === "image" &&
			isObject(leafValue) &&
			isLeaf(leafValue.type) &&
			leafValue.type.value === "shape"
		) {
			const target = ensureResult(index);
			target.image = {
				...leafValue,
				type: {...leafValue.type, value: "regularShape"},
			};
			continue;
		}

		// 4. Recurse into constructor children
		const nestedKind =
			kind === "style" && (IMAGE_KINDS as readonly string[]).includes(key)
				? (key as Kind)
				: childKind(kind, key);
		if (
			nestedKind &&
			isObject(leafValue) &&
			(!isLeaf(leafValue) ||
				(nestedKind === "text" && isTextValueBranch(leafValue)))
		) {
			const normalized = normalizeNode(
				leafValue,
				nestedKind,
				keyPath,
				sink,
			);
			if (normalized !== leafValue || result) {
				ensureResult(index)[key] = normalized;
			}
			continue;
		}

		// 5. Diagnostics for legacy spellings that do nothing at runtime
		if (sink) {
			const inertTarget = inertAliasTarget(kind, key);
			if (inertTarget) {
				sink({
					code: "inert-alias",
					severity: "warning",
					path: keyPath,
					message: `"${keyPath}" is ignored by the runtime (only "${inertTarget}" is read). Left unchanged so rendering stays identical.`,
				});
			}
		}
		if (result) {
			result[key] = leafValue;
		}
	}
	return result ?? node;
}

/**
 * Stage 1 drop-in: returns a declaration tree that the unmodified
 * `declarationToStyle` renders. Trees without canonical flat segments are
 * returned as the exact same object reference.
 */
export function normalizeDeclaration<T>(
	declaration: T,
	onDiagnostic?: Sink,
): T {
	if (!isObject(declaration)) {
		return declaration;
	}
	return normalizeNode(declaration, "style", "", onDiagnostic) as T;
}

/** Normalize the `{group: declaration}` object returned by compiled `declarationFunction`s. */
export function normalizeGroupedDeclaration<T>(
	grouped: T,
	onDiagnostic?: Sink,
): T {
	if (!isObject(grouped)) {
		return grouped;
	}
	let result: Record<string, unknown> | undefined;
	for (const [group, declaration] of Object.entries(grouped)) {
		const normalized = normalizeDeclaration(declaration, onDiagnostic);
		if (normalized !== declaration && !result) {
			result = {...grouped};
		}
		if (result) {
			result[group] = normalized;
		}
	}
	return (result ?? grouped) as T;
}

/** Normalize and collect every diagnostic (lint / CI usage). */
export function inspectDeclaration<T>(declaration: T): {
	declaration: T;
	diagnostics: Diagnostic[];
} {
	const diagnostics: Diagnostic[] = [];
	const normalized = normalizeDeclaration(declaration, (d) =>
		diagnostics.push(d),
	);
	return {declaration: normalized, diagnostics};
}

/**
 * Wrap a compiled style module's `styleOptions` so its declarations are
 * normalized before `createCachedStyleFunction` hands them to
 * `declarationToStyle`. Hashing and caching stay untouched.
 */
export function withFlatStyleNormalization<
	T extends {declarationFunction: (...args: never[]) => unknown},
>(styleOptions: T, onDiagnostic?: Sink): T {
	const original = styleOptions.declarationFunction as (
		...args: unknown[]
	) => unknown;
	return {
		...styleOptions,
		declarationFunction: (...args: Parameters<T["declarationFunction"]>) =>
			normalizeGroupedDeclaration(original(...args), onDiagnostic),
	};
}

// ---------------------------------------------------------------------------
// Stage 2 preview: resolved Mapsight declaration -> OpenLayers FlatStyle
// ---------------------------------------------------------------------------

export type FlatStyle = Record<string, unknown>;

const NONE_ABLE = new Set(["fill", "stroke", "src"]);
const DEFAULT_STROKE_WIDTH = 1;

// Value parsers mirroring `@mapsight/lib-ol/style/declarationToStyle`.
const parseNumber = (a: unknown): number | undefined => {
	if (typeof a === "number") {
		return Number.isFinite(a) ? a : undefined;
	}
	if (typeof a === "string") {
		const parsed = parseFloat(a);
		return Number.isFinite(parsed) ? parsed : undefined;
	}
	return undefined;
};
const numberValue = (a: unknown) => parseNumber(a) ?? 0;
const intValue = (a: unknown) => {
	const parsed = parseNumber(a);
	return parsed !== undefined ? Math.trunc(parsed) : 0;
};
const boolishValue = (a: unknown) =>
	a === true || a === 1 || a === "1" || a === "true";
const unitFromAnchorValue = (a: unknown) =>
	a && typeof a === "string" && a.includes("px") ? "pixels" : "fraction";
const parseNumberArray = (
	a: unknown,
	options?: {allowEmptyArray?: boolean},
): number[] | undefined => {
	let parts: unknown[];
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
	const numbers: number[] = [];
	for (const part of parts) {
		const parsed = parseNumber(part);
		if (parsed === undefined) {
			return undefined;
		}
		numbers.push(parsed);
	}
	return numbers;
};
const parseNumberPair = (a: unknown): [number, number] | undefined => {
	const parsed = parseNumberArray(a);
	return parsed && parsed.length === 2 ? [parsed[0]!, parsed[1]!] : undefined;
};
const parsePadding = (
	a: unknown,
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
const parseScale = (a: unknown): number | [number, number] | undefined => {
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
const isNumberLike = (a: unknown) =>
	typeof a === "number" ||
	(typeof a === "string" && /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(a));

const isNonNegativeFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value >= 0;

const isPositiveFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && value > 0;

const colorToRgba = (color: unknown): number[] => {
	if (Array.isArray(color)) {
		return [...(color as number[])];
	}
	return [...asArray(typeof color === "string" ? color : "#000")];
};

/** Resolve one constructor node to its constructor option values, like `_declarationToStyle`. */
function resolveLeaves(
	node: Record<string, unknown>,
	kind: Kind,
	path: string,
	sink: Sink,
): {
	options: Record<string, unknown>;
	children: Record<string, Record<string, unknown>>;
} {
	const options: Record<string, unknown> = {};
	const children: Record<string, Record<string, unknown>> = {};
	for (const [key, raw] of Object.entries(node)) {
		const keyPath = `${path}-${key}`;
		if (!isObject(raw)) {
			continue;
		}
		if (!isLeaf(raw)) {
			if (childKind(kind, key)) {
				children[key] = raw;
			} else {
				sink({
					code: "unknown-key",
					severity: "warning",
					path: keyPath,
					message: `"${keyPath}" is not a constructor of ${kind}; Mapsight ignores it.`,
				});
			}
			continue;
		}
		const value = raw.value;
		if (value === undefined) {
			continue;
		}
		if (value === "unset" || (value === "none" && NONE_ABLE.has(key))) {
			delete options[key];
			delete children[key];
			continue;
		}
		switch (key) {
			case "snapToPixel":
			case "rotateWithView":
				options[key] = boolishValue(value);
				break;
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
				const parsed = parseNumber(value);
				if (parsed !== undefined) {
					options[key] = parsed;
				}
				break;
			}
			case "scale": {
				const parsed = parseScale(value);
				if (parsed !== undefined) {
					options.scale = parsed;
				}
				break;
			}
			case "displacement": {
				const parsed = parseNumberPair(value);
				if (parsed !== undefined) {
					options.displacement = parsed;
				}
				break;
			}
			case "padding": {
				const parsed = parsePadding(value);
				if (parsed !== undefined) {
					options.padding = parsed;
				}
				break;
			}
			case "offset": {
				if (kind === "stroke") {
					const parsed = parseNumber(value);
					if (parsed !== undefined) {
						options.offset = parsed;
					}
				} else {
					const parsed = parseNumberPair(value);
					if (parsed !== undefined) {
						options.offset = parsed;
					}
				}
				break;
			}
			case "sizeX":
			case "sizeY":
			case "imgSizeX":
			case "imgSizeY": {
				const option = key.startsWith("size") ? "size" : "imgSize";
				const current = (options[option] as number[] | undefined) ?? [
					0, 0,
				];
				current[key.endsWith("X") ? 0 : 1] = numberValue(value);
				options[option] = current;
				break;
			}
			case "anchorX":
			case "anchorY": {
				const current = (options.anchor as number[] | undefined) ?? [
					0, 0,
				];
				current[key === "anchorX" ? 0 : 1] = numberValue(value);
				options.anchor = current;
				options[key === "anchorX" ? "anchorXUnits" : "anchorYUnits"] =
					unitFromAnchorValue(value);
				break;
			}
			case "offsetX":
			case "offsetY": {
				const current = (options.offset as number[] | undefined) ?? [
					0, 0,
				];
				current[key === "offsetX" ? 0 : 1] = numberValue(value);
				options.offset = current;
				options[key] = numberValue(value);
				break;
			}
			case "colorRed":
			case "colorGreen":
			case "colorBlue":
			case "colorAlpha": {
				const index = [
					"colorRed",
					"colorGreen",
					"colorBlue",
					"colorAlpha",
				].indexOf(key);
				const current = Array.isArray(options.color)
					? [...(options.color as number[])]
					: [0, 0, 0, 1];
				current[index] =
					index === 3 ? numberValue(value) : intValue(value);
				options.color = current;
				break;
			}
			case "lineDash": {
				const parsed = parseNumberArray(value, {allowEmptyArray: true});
				if (parsed !== undefined) {
					options.lineDash = parsed;
				}
				break;
			}
			default:
				options[key] = value;
		}
	}

	if (kind === "fill" || kind === "stroke") {
		if (options.opacity !== undefined) {
			const parsedOpacity = parseNumber(options.opacity);
			delete options.opacity;
			if (parsedOpacity !== undefined) {
				const color = colorToRgba(options.color);
				color[3] = (color[3] ?? 1) * parsedOpacity;
				options.color = color;
				sink({
					code: "composed",
					severity: "info",
					path: `${path}-opacity`,
					message: "Paint opacity multiplied into the color alpha.",
				});
			}
		}
		if (options.minOpacity !== undefined) {
			const parsedMinOpacity = parseNumber(options.minOpacity);
			delete options.minOpacity;
			if (parsedMinOpacity !== undefined && options.color != null) {
				const color = colorToRgba(options.color);
				color[3] = Math.max(
					color[3] ?? 1,
					Math.min(1, parsedMinOpacity),
				);
				options.color = color;
				sink({
					code: "composed",
					severity: "info",
					path: `${path}-minOpacity`,
					message: "Minimum opacity applied to the color alpha.",
				});
			}
		}
	}
	if (kind === "stroke" && options.widthOffset !== undefined) {
		const parsedOffset = parseNumber(options.widthOffset);
		delete options.widthOffset;
		if (parsedOffset !== undefined) {
			const width = parseNumber(options.width) ?? DEFAULT_STROKE_WIDTH;
			options.width = Math.max(0, width + parsedOffset);
			sink({
				code: "composed",
				severity: "info",
				path: `${path}-widthOffset`,
				message: "Width offset added to the stroke width.",
			});
		}
	}
	return {options, children};
}

function coerce(
	spec: LeafSpec,
	value: unknown,
	path: string,
	sink: Sink,
): {ok: true; value: unknown} | {ok: false} {
	switch (spec.type) {
		case "number":
			if (typeof value === "number") {
				return {ok: true, value};
			}
			if (isNumberLike(value)) {
				return {ok: true, value: parseFloat(String(value))};
			}
			break;
		case "string":
			if (typeof value === "string") {
				return {ok: true, value};
			}
			if (typeof value === "number" || typeof value === "boolean") {
				return {ok: true, value: String(value)};
			}
			break;
		case "boolean":
			if (typeof value === "boolean") {
				return {ok: true, value};
			}
			if (value === "false") {
				sink({
					code: "type-mismatch",
					severity: "lossy",
					path,
					message: `"${path}: false" is a truthy string for the OpenLayers constructor; flat styles would read false.`,
				});
				return {ok: false};
			}
			return {ok: true, value: Boolean(value)};
		case "color":
			if (typeof value === "string" || Array.isArray(value)) {
				return {ok: true, value};
			}
			break;
		case "number-array":
		case "size":
			if (
				Array.isArray(value) &&
				value.every((part) => typeof part === "number")
			) {
				return {ok: true, value};
			}
			if (spec.type === "size" && typeof value === "number") {
				return {ok: true, value};
			}
			break;
	}
	sink({
		code: "type-mismatch",
		severity: "lossy",
		path,
		message: `"${path}" has a ${typeof value} value (${JSON.stringify(value)}) where OpenLayers expects ${spec.type}.`,
	});
	return {ok: false};
}

function emitKind(
	node: Record<string, unknown>,
	kind: Kind,
	flatPrefix: string,
	path: string,
	out: FlatStyle,
	sink: Sink,
): void {
	const {options, children} = resolveLeaves(node, kind, path, sink);
	const spec = KINDS[kind];
	for (const [key, value] of Object.entries(options)) {
		const keyPath = `${path}-${key}`;
		if (key === "snapToPixel" || key === "imgSize") {
			sink({
				code: "inert-dropped",
				severity: "info",
				path: keyPath,
				message: `"${key}" has no effect in OpenLayers 10 and is not emitted.`,
			});
			continue;
		}
		if (kind === "text" && key === "offset") {
			continue; // set as a side effect of offsetX/offsetY; Text ignores it
		}
		if (kind === "icon" && (key === "offsetX" || key === "offsetY")) {
			continue; // set as a side effect for Text compatibility; Icon ignores it
		}
		const leafSpec = spec.leaves.find((candidate) => candidate.key === key);
		if (!leafSpec) {
			const legacy = legacyKeySpec(kind, key);
			sink({
				code: legacy ? "mapsight-only" : "unknown-key",
				severity: legacy ? "lossy" : "warning",
				path: keyPath,
				message: legacy
					? legacy.note
					: `"${keyPath}" is not an OpenLayers ${kind} option and is not emitted.`,
			});
			continue;
		}
		if (kind === "icon" && ["size", "anchor", "offset"].includes(key)) {
			sink({
				code: "pair-merged",
				severity: "info",
				path: keyPath,
				message: `X/Y halves merged into ${flatPrefix}${leafSpec.flat.join("-")}.`,
			});
		}
		const coerced = coerce(leafSpec, value, keyPath, sink);
		if (coerced.ok) {
			out[flatPrefix + leafSpec.flat.join("-")] = coerced.value;
		}
	}
	for (const [key, value] of Object.entries(children)) {
		const childSpec = spec.children.find(
			(candidate) => candidate.key === key,
		)!;
		emitKind(
			value,
			childSpec.kind,
			`${flatPrefix}${childSpec.flat.join("-")}-`,
			`${path}-${key}`,
			out,
			sink,
		);
	}
}

/**
 * Convert one resolved root declaration (a group of a compiled
 * `declarationFunction` result) into an OpenLayers flat style.
 * Returns `style: null` where Mapsight would not draw the group.
 */
export function toFlatStyle(declaration: unknown): {
	style: FlatStyle | null;
	diagnostics: Diagnostic[];
} {
	const diagnostics: Diagnostic[] = [];
	const sink: Sink = (d) => diagnostics.push(d);
	if (!isObject(declaration)) {
		return {style: null, diagnostics};
	}
	const root = normalizeDeclaration<Record<string, unknown>>(declaration);
	if (isLeaf(root.display) && root.display.value === "none") {
		return {style: null, diagnostics};
	}

	const out: FlatStyle = {};
	const imageType =
		isObject(root.image) && isLeaf(root.image.type)
			? root.image.type.value
			: undefined;

	for (const [key, value] of Object.entries(root)) {
		if (key === "image" || key === "display") {
			continue;
		}
		if ((IMAGE_KINDS as readonly string[]).includes(key)) {
			if (key !== imageType) {
				if (isObject(value)) {
					sink({
						code: "inactive-image",
						severity: "info",
						path: key,
						message: `"${key}-*" is ignored without "image-type: ${key}".`,
					});
				}
				continue;
			}
			if (isObject(value) && !isLeaf(value)) {
				const resolved = resolveLeaves(
					value,
					key as Kind,
					key,
					() => {},
				);
				if (key === "icon") {
					const src = resolved.options.src;
					if (!(typeof src === "string" && src.length > 0)) {
						continue; // Mapsight draws no icon without a source
					}
				} else if (key === "circle") {
					if (!isNonNegativeFiniteNumber(resolved.options.radius)) {
						continue; // Mapsight draws no circle without a non-negative finite radius
					}
				} else if (key === "regularShape") {
					if (
						!isPositiveFiniteNumber(resolved.options.points) ||
						!isNonNegativeFiniteNumber(resolved.options.radius)
					) {
						continue; // Mapsight draws no regularShape without valid points and radius
					}
				}
				const childSpec = KINDS.style.children.find(
					(spec) => spec.key === key,
				)!;
				emitKind(
					value,
					key as Kind,
					`${childSpec.flat.join("-")}-`,
					key,
					out,
					sink,
				);
			}
			continue;
		}
		if (!isObject(value)) {
			continue;
		}
		if (isLeaf(value)) {
			if (key === "zIndex") {
				const coerced = coerce(
					KINDS.style.leaves[0]!,
					value.value,
					"zIndex",
					sink,
				);
				if (coerced.ok) {
					out["z-index"] = coerced.value;
				}
				continue;
			}
			if (value.value === "unset" || value.value === "none") {
				continue;
			}
			const legacy = legacyKeySpec("root", key);
			sink({
				code: legacy ? "mapsight-only" : "unknown-key",
				severity: legacy ? "lossy" : "warning",
				path: key,
				message: legacy
					? legacy.note
					: `"${key}" is not an OpenLayers style option.`,
			});
			continue;
		}
		const childSpec = KINDS.style.children.find((spec) => spec.key === key);
		if (childSpec) {
			emitKind(
				value,
				childSpec.kind,
				`${childSpec.flat.join("-")}-`,
				key,
				out,
				sink,
			);
			continue;
		}
		const legacy = legacyKeySpec("root", key);
		sink({
			code: legacy ? "mapsight-only" : "unknown-key",
			severity: legacy ? "lossy" : "warning",
			path: key,
			message: legacy
				? legacy.note
				: `"${key}" is not an OpenLayers style option.`,
		});
	}
	if (out["text-value"] === undefined) {
		for (const key of Object.keys(out)) {
			if (key.startsWith("text-")) {
				delete out[key]; // OpenLayers draws no text without a value, like Mapsight
			}
		}
	}
	return {style: out, diagnostics};
}

export const isLossy = (diagnostics: Diagnostic[]): boolean =>
	diagnostics.some((diagnostic) => diagnostic.severity === "lossy");
