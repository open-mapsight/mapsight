/**
 * AST-based SCSS migrator: legacy Mapsight vector-style property names ->
 * canonical OpenLayers flat-style names, plus the compile-time Stage-1 CSS
 * pre-pass (`canonicalizeFlatStyleCss`).
 *
 * - Parses with `postcss-scss` and only edits `decl.prop` and nested-block
 *   selectors, so variables, nesting, mixins, comments and formatting stay
 *   byte-identical.
 * - Tracks the namespace prefix of Sass nested property blocks (`text: {`).
 * - Renames only unambiguous `legacy` steps from the property table. Pairs,
 *   inert names, lower-case aliases, dynamic (interpolated) names and
 *   stage-gated renames are flagged for manual review and never rewritten.
 */
import postcss, {
	type ChildNode,
	type Container,
	type Declaration,
	type Root,
	type Rule,
} from "postcss";
import * as scssSyntax from "postcss-scss";

import {
	type Resolution,
	type Step,
	canonicalToConstructorSegments,
	resolvePath,
} from "./paths.ts";

/**
 * `compile`: canonical names are normalized before the compiler splits them
 * (`canonicalizeFlatStyleCss` or compiler-level normalization), making every
 * table rename exact.
 * `runtime`: only the runtime normalizer runs on compiled declarations; renames
 * it cannot reproduce exactly are flagged instead.
 */
export type Stage = "compile" | "runtime";

export type FlagCode =
	| "lossy-pair"
	| "inert-alias"
	| "legacy-inert"
	| "dynamic-property"
	| "requires-compile-stage"
	| "canonical-spelling"
	| "mapsight-extension"
	| "unknown-property"
	| "namespace-leaf";

export type Change = {
	line: number;
	column: number;
	/** Property text as written. */
	from: string;
	/** Property text after migration. */
	to: string;
	/** Full declaration path (namespace prefix + property). */
	path: string;
	canonical: string;
	/** Only exact with compile-time normalization. */
	compileStageOnly: boolean;
	nested: boolean;
};

export type Flag = {
	code: FlagCode;
	severity: "review" | "info";
	line: number;
	column: number;
	prop: string;
	path: string;
	message: string;
	suggestion?: string;
};

export type FileStatus =
	"migrated" | "needs-review" | "clean" | "not-vector-style" | "parse-error";

export type MigrationResult = {
	output: string;
	changes: Change[];
	flags: Flag[];
	vectorStyle: boolean;
	status: FileStatus;
	declarations: number;
	error?: string;
};

/** Renames that the runtime normalizer alone cannot reproduce. */
const COMPILE_STAGE_ONLY = new Set([
	"text.text", // `text-value` collides with the compiled `{value}` leaf marker
	"stroke.lineDashOffset", // prefix collision with `line-dash`
	"icon.anchorOrigin", // prefix collision with `icon-anchor`
	"icon.anchorXUnits",
	"icon.anchorYUnits",
	"icon.offsetOrigin", // prefix collision with `icon-offset`
	"style.regularShape", // constructor map is keyed by the root name
]);

/** Property names that are ordinary DOM/SVG CSS and therefore no vector-style signal. */
const DOM_CSS_OVERLAP = new Set([
	"display",
	"fill",
	"fill-opacity",
	"stroke",
	"stroke-width",
	"stroke-opacity",
	"stroke-linecap",
	"stroke-linejoin",
	"stroke-miterlimit",
	"z-index",
	"text-align",
	"text-overflow",
	"text-justify",
]);

/** Sass nested property block: `name:` followed by whitespace or nothing (`a:hover` is a selector). */
const NESTED_BLOCK = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/s;
const INTERPOLATION = /#\{/;

type PendingFlag = Omit<Flag, "severity"> & {
	severity: Flag["severity"];
	strong: boolean;
};

type Walk = {
	stage: Stage;
	changes: Change[];
	flags: PendingFlag[];
	vectorSignal: boolean;
	declarations: number;
};

function position(node: ChildNode): {line: number; column: number} {
	return {
		line: node.source?.start?.line ?? 0,
		column: node.source?.start?.column ?? 0,
	};
}

function isCompileStageOnly(step: Step): boolean {
	return COMPILE_STAGE_ONLY.has(`${step.kind}.${step.constructorKey}`);
}

function isStrongSignal(resolution: Resolution, fullPath: string): boolean {
	if (DOM_CSS_OVERLAP.has(fullPath)) {
		return false;
	}
	return (
		resolution.steps.length > 0 &&
		resolution.steps.every((step) => step.status !== "unknown") &&
		resolution.steps.some(
			(step) => step.status !== "identity" || step.child,
		)
	);
}

function replaceLeadingPropertyName(
	selector: string,
	fromName: string,
	toName: string,
): string {
	const index = selector.indexOf(fromName);
	if (index < 0) {
		return selector;
	}
	return `${selector.slice(0, index)}${toName}${selector.slice(index + fromName.length)}`;
}

/** Migrate the property segments of one declaration or nested block name. */
function migrateSegments(
	walk: Walk,
	node: ChildNode,
	prefix: string[],
	own: string[],
	propText: string,
	isNamespace: boolean,
): string[] {
	const segments = [...prefix, ...own];
	const resolution = resolvePath(segments);
	const fullPath = segments.join("-");
	const {line, column} = position(node);
	if (isStrongSignal(resolution, fullPath)) {
		walk.vectorSignal = true;
	}

	const replaced: string[] = [];
	let cursor = prefix.length;
	const pushFlag = (
		flag: Omit<PendingFlag, "line" | "column" | "prop" | "path">,
	) =>
		walk.flags.push({
			...flag,
			line,
			column,
			prop: propText,
			path: fullPath,
		});

	for (const step of resolution.steps) {
		if (step.to <= prefix.length) {
			continue; // belongs to an enclosing nested block
		}
		const from = Math.max(step.from, prefix.length);
		replaced.push(...segments.slice(cursor, from));
		cursor = step.to;
		const ownSegments = segments.slice(from, step.to);

		switch (step.status) {
			case "legacy": {
				if (walk.stage === "runtime" && isCompileStageOnly(step)) {
					replaced.push(...ownSegments);
					pushFlag({
						code: "requires-compile-stage",
						severity: "review",
						strong: true,
						message: `"${ownSegments.join("-")}" -> "${step.canonical!.join("-")}" is only exact with compile-time normalization (runtime-only normalization changes cascade or constructor resolution).`,
						suggestion: step.canonical!.join("-"),
					});
					break;
				}
				replaced.push(...step.canonical!);
				break;
			}
			case "legacy-pair": {
				replaced.push(...ownSegments);
				pushFlag({
					code: "lossy-pair",
					severity: "review",
					strong: true,
					message: `"${ownSegments.join("-")}" is one half of ${step.legacy!.pair!.flatKey}. ${step.legacy!.note} Merging halves across rules, states and mixins cannot be proven statically.`,
				});
				break;
			}
			case "legacy-inert":
				replaced.push(...ownSegments);
				pushFlag({
					code: "legacy-inert",
					severity: "review",
					strong: true,
					message: step.legacy!.note,
				});
				break;
			case "inert-alias":
				replaced.push(...ownSegments);
				pushFlag({
					code: "inert-alias",
					severity: "review",
					strong: true,
					message: `"${ownSegments.join("-")}" is never read by the case-sensitive runtime (it reads "${step.aliasOf}"). A canonical spelling would start rendering it, so it is not renamed.`,
				});
				break;
			case "canonical":
				replaced.push(...ownSegments);
				pushFlag({
					code: "canonical-spelling",
					severity: "info",
					strong: false,
					message:
						"Canonical spelling; inert until Stage 1 normalization is enabled, active afterwards.",
				});
				break;
			case "composed":
			case "mapsight-only":
				replaced.push(...ownSegments);
				pushFlag({
					code: "mapsight-extension",
					severity: "info",
					strong: false,
					message:
						step.legacy?.note ??
						"Mapsight extension without a flat-style equivalent.",
				});
				break;
			case "unknown":
				replaced.push(...ownSegments);
				pushFlag({
					code: "unknown-property",
					severity: "info",
					strong: false,
					message: `"${segments.slice(step.from, step.to).join("-")}" is not read by the Mapsight runtime or OpenLayers ${step.kind}.`,
				});
				break;
			default:
				replaced.push(...ownSegments);
		}
	}
	replaced.push(...segments.slice(cursor));

	if (
		!isNamespace &&
		!resolution.leaf &&
		resolution.steps.length > 0 &&
		resolution.steps.every(
			(step) =>
				step.status === "identity" ||
				step.status === "legacy" ||
				step.status === "canonical",
		)
	) {
		pushFlag({
			code: "namespace-leaf",
			severity: "info",
			strong: false,
			message: `Value assigned to the "${fullPath}" namespace itself (for example unset/none).`,
		});
	}
	return replaced;
}

function visitDeclaration(
	walk: Walk,
	decl: Declaration,
	prefix: string[],
): void {
	const prop = decl.prop;
	if (prop.startsWith("$") || prop.startsWith("--") || prop.startsWith("@")) {
		return;
	}
	walk.declarations += 1;
	const {line, column} = position(decl);
	if (INTERPOLATION.test(prop)) {
		const fullPath = [...prefix, prop].join("-");
		walk.flags.push({
			code: "dynamic-property",
			severity: "review",
			strong: false,
			line,
			column,
			prop,
			path: fullPath,
			message:
				"Interpolated property name; the resolved name cannot be proven statically.",
		});
		return;
	}
	const own = prop.split("-");
	const migrated = migrateSegments(walk, decl, prefix, own, prop, false);
	const next = migrated.join("-");
	if (next !== prop) {
		walk.changes.push({
			line,
			column,
			from: prop,
			to: next,
			path: [...prefix, ...own].join("-"),
			canonical: [...prefix, ...migrated].join("-"),
			compileStageOnly: resolvePath([...prefix, ...own]).steps.some(
				(step) =>
					step.status === "legacy" &&
					isCompileStageOnly(step) &&
					step.from >= prefix.length,
			),
			nested: prefix.length > 0,
		});
		decl.prop = next;
	}
}

function visitNestedBlock(
	walk: Walk,
	rule: Rule,
	prefix: string[],
	name: string,
	shorthand: string,
): void {
	const own = name.split("-");
	const migrated = INTERPOLATION.test(name)
		? own
		: migrateSegments(walk, rule, prefix, own, name, true);
	const next = migrated.join("-");
	if (next !== name) {
		const {line, column} = position(rule);
		walk.changes.push({
			line,
			column,
			from: `${name}:`,
			to: `${next}:`,
			path: [...prefix, ...own].join("-"),
			canonical: [...prefix, ...migrated].join("-"),
			compileStageOnly: resolvePath([...prefix, ...own]).steps.some(
				(step) =>
					step.status === "legacy" &&
					isCompileStageOnly(step) &&
					step.from >= prefix.length,
			),
			nested: true,
		});
		rule.selector = replaceLeadingPropertyName(rule.selector, name, next);
		if (rule.raws.selector) {
			rule.raws.selector.raw = replaceLeadingPropertyName(
				rule.raws.selector.raw,
				name,
				next,
			);
			rule.raws.selector.value = replaceLeadingPropertyName(
				rule.raws.selector.value,
				name,
				next,
			);
		}
	}
	if (shorthand.trim()) {
		walk.declarations += 1;
	}
	visitContainer(walk, rule, [...prefix, ...migrated]);
}

function visitContainer(
	walk: Walk,
	container: Container,
	prefix: string[],
): void {
	for (const node of container.nodes ?? []) {
		if (node.type === "decl") {
			visitDeclaration(walk, node, prefix);
		} else if (node.type === "rule") {
			const nested = NESTED_BLOCK.exec(node.selector.trim());
			if (nested && !INTERPOLATION.test(nested[1]!)) {
				visitNestedBlock(
					walk,
					node,
					prefix,
					nested[1]!,
					nested[2] ?? "",
				);
			} else {
				visitContainer(walk, node, []);
			}
		} else if (node.type === "atrule") {
			// Control flow (@if, @each, @include ... { content }) keeps the namespace.
			visitContainer(walk, node, prefix);
		}
	}
}

/** Add merge suggestions to pair flags whose partner sits in the same block. */
function suggestPairs(flags: PendingFlag[], root: Root): void {
	const byPosition = new Map<string, PendingFlag>();
	for (const flag of flags) {
		if (flag.code === "lossy-pair") {
			byPosition.set(`${flag.line}:${flag.column}`, flag);
		}
	}
	if (byPosition.size === 0) {
		return;
	}
	const flagOf = (decl: Declaration) =>
		byPosition.get(
			`${decl.source?.start?.line}:${decl.source?.start?.column}`,
		);
	const wrap = (value: string) =>
		/\s/.test(value.trim()) ? `(${value.trim()})` : value.trim();
	const visit = (container: Container) => {
		const decls = (container.nodes ?? []).filter(
			(node): node is Declaration => node.type === "decl",
		);
		for (const decl of decls) {
			const flag = flagOf(decl);
			if (!flag || !decl.prop.endsWith("X")) {
				continue;
			}
			const base = decl.prop.slice(0, -1);
			const partner = decls.find(
				(candidate) =>
					candidate.prop === `${base}Y` && flagOf(candidate),
			);
			if (!partner) {
				continue;
			}
			const suggestion = `${base}: ${wrap(decl.value)} ${wrap(partner.value)}; — only if no other rule, state or mixin sets one half on its own (the runtime normalizer accepts "x y")`;
			flag.suggestion = suggestion;
			flagOf(partner)!.suggestion = suggestion;
		}
		for (const node of container.nodes ?? []) {
			if ("nodes" in node && node.nodes) {
				visit(node);
			}
		}
	};
	visit(root);
	for (const flag of byPosition.values()) {
		if (!flag.suggestion) {
			flag.message +=
				" Its partner is not declared in the same block; Mapsight fills a missing half with 0.";
		}
	}
}

export function migrateScss(
	source: string,
	options: {stage?: Stage; file?: string} = {},
): MigrationResult {
	const stage = options.stage ?? "compile";
	let root: Root;
	try {
		root = scssSyntax.parse(source, {from: options.file});
	} catch (error) {
		return {
			output: source,
			changes: [],
			flags: [],
			vectorStyle: false,
			status: "parse-error",
			declarations: 0,
			error: error instanceof Error ? error.message : String(error),
		};
	}
	const walk: Walk = {
		stage,
		changes: [],
		flags: [],
		vectorSignal: false,
		declarations: 0,
	};
	visitContainer(walk, root, []);
	const vectorStyle = walk.vectorSignal || walk.changes.length > 0;
	suggestPairs(walk.flags, root);

	// Outside vector styles only interpolated names are worth noting, and only as info.
	const flags: Flag[] = walk.flags
		.filter((flag) => vectorStyle || flag.code === "dynamic-property")
		.map(({strong: _strong, ...flag}) =>
			!vectorStyle && flag.code === "dynamic-property"
				? {...flag, severity: "info" as const}
				: flag,
		);

	const output =
		walk.changes.length > 0 ? root.toString(scssSyntax.stringify) : source;
	const hasReview = flags.some((flag) => flag.severity === "review");
	const status: FileStatus = !vectorStyle
		? "not-vector-style"
		: hasReview
			? "needs-review"
			: walk.changes.length > 0
				? "migrated"
				: "clean";
	return {
		output,
		changes: walk.changes,
		flags,
		vectorStyle,
		status,
		declarations: walk.declarations,
	};
}

/** Parse + stringify without changes; proves formatting is preserved. */
export function roundTrip(source: string): string {
	return scssSyntax.parse(source).toString(scssSyntax.stringify);
}

/**
 * Compile-time Stage-1 pre-pass on compiled CSS before
 * `compileMapsightVectorStyle` splits property names:
 * `text-offset-x` -> `text-offsetX`, `text-value` -> `text-text`,
 * `z-index` -> `zIndex`, `shape-points` -> `regularShape-points`.
 * Legacy names and non-vector-style CSS declarations are untouched.
 */
export function canonicalizeFlatStyleCss(css: string): string {
	const root = postcss.parse(css);
	let changed = false;
	const visit = (container: Container, prefix: string[]) => {
		for (const node of container.nodes ?? []) {
			if (node.type === "decl") {
				const segments = [...prefix, ...node.prop.split("-")];
				const next = canonicalToConstructorSegments(segments);
				// A canonical step spanning the nested-rule prefix cannot be expressed by renaming the leaf prop.
				if (
					next !== segments &&
					prefix.every((segment, index) => next[index] === segment)
				) {
					node.prop = next.slice(prefix.length).join("-");
					changed = true;
				}
			} else if (node.type === "rule") {
				// Mirrors mapRule: identifier-only nested rules are property namespaces.
				const isPropertyRule =
					/^[A-Za-z_][\w-]*$/.test(node.selector) &&
					container.type === "rule";
				visit(node, isPropertyRule ? [...prefix, node.selector] : []);
			} else if (node.type === "atrule") {
				visit(node, prefix);
			}
		}
	};
	visit(root, []);
	return changed ? root.toString() : css;
}
