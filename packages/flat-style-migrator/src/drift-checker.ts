/**
 * Drift checker: compares the installed OpenLayers flat-style vocabulary
 * against what Mapsight's compiler (`mapDeclaration`) and runtime
 * (`declarationToStyle`) actually do with each property name.
 *
 * Sources are only read. Evidence is gathered three ways:
 * - static parsing of `ol/style/flat.js` JSDoc, `flat.d.ts` and `ol/style/*`
 *   constructor `Options` typedefs,
 * - instrumenting `ol/render/canvas/style.js#buildStyle` with a Proxy that
 *   records every key the canvas flat runtime probes,
 * - simulating `mapDeclaration` + `declarationToStyle` rules from the repo.
 */
import {createHash} from "node:crypto";
import {existsSync, readFileSync, realpathSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

import {canonicalToConstructorSegments, resolvePath} from "./paths.ts";
import {
	KINDS,
	type Kind,
	LEGACY_KEYS,
	canonicalFlatKeys,
	prefixCollisions,
} from "./property-table.ts";

export type FlatKeyDoc = {
	key: string;
	typedef: string;
	jsdocType: string;
	dtsType?: string;
	defaultValue?: string;
	description: string;
	canvasOnly: boolean;
	webglOnly: boolean;
};

export type OlSnapshot = {
	root: string;
	version: string;
	flatJsSha256: string;
	flatDtsSha256: string;
	keys: FlatKeyDoc[];
	/** Keys the canvas flat runtime probes (instrumented). */
	runtimeKeys: string[];
	constructorOptions: Record<string, string[]>;
};

export type MapsightSnapshot = {
	root: string;
	files: Record<string, {sha256: string; workingTreeDiffers?: boolean}>;
	splitsOnDash: boolean;
	switchKeys: string[];
	imageTypes: string[];
	noneAbleProps: string[];
	composedKeys: string[];
	parsedConverters: string[];
	constructorsMap: Record<string, string>;
	documentedNames: Array<{
		name: string;
		description: string;
		deprecated: boolean | string;
	}>;
	ideCaseAliases: Record<string, string>;
};

export type RuntimeVerdict = {
	/** works: reaches a real constructor option; inert: silently ignored; broken: corrupts the style */
	effect: "works" | "inert" | "unreachable" | "broken" | "image-type-gated";
	constructorPath: string[];
	detail: string;
};

const sha256 = (text: string) =>
	createHash("sha256").update(text).digest("hex");

// ---------------------------------------------------------------------------
// OpenLayers side
// ---------------------------------------------------------------------------

export function parseFlatJsDoc(source: string): FlatKeyDoc[] {
	const keys: FlatKeyDoc[] = [];
	const blocks = source.match(/\/\*\*[\s\S]*?\*\//g) ?? [];
	for (const block of blocks) {
		const typedef = /@typedef \{Object\} (Flat\w+)/.exec(block)?.[1];
		if (!typedef) {
			continue;
		}
		const lines = block
			.split("\n")
			.map((line) =>
				line.replace(/^\s*\/?\*+\/?\s?/, "").replace(/\*\/$/, ""),
			);
		let current: FlatKeyDoc | null = null;
		for (const line of lines) {
			const match =
				/^@property \{(.+?)\} \[([a-z0-9-]+)(?:=([^\]]*))?\]\s*(.*)$/.exec(
					line,
				);
			if (match) {
				current = {
					key: match[2]!,
					typedef,
					jsdocType: match[1]!,
					defaultValue: match[3],
					description: match[4]!.trim(),
					canvasOnly: false,
					webglOnly: false,
				};
				keys.push(current);
				continue;
			}
			if (line.startsWith("@")) {
				current = null;
				continue;
			}
			if (current && line.trim()) {
				current.description += ` ${line.trim()}`;
			}
		}
	}
	for (const key of keys) {
		key.webglOnly = /\(WebGL only\)/.test(key.description);
		key.canvasOnly = /\(Canvas only\)|applies to Canvas only/.test(
			key.description,
		);
	}
	return keys;
}

export function parseFlatDts(source: string): Map<string, string> {
	const types = new Map<string, string>();
	for (const match of source.matchAll(/"([a-z0-9-]+)"\?: ([^;]+);/g)) {
		types.set(
			match[1]!,
			match[2]!.replace(/\s*\|\s*undefined$/, "").trim(),
		);
	}
	return types;
}

export function parseConstructorOptions(source: string): string[] {
	const block = /@typedef \{Object\} Options([\s\S]*?)\*\//.exec(source)?.[1];
	if (!block) {
		return [];
	}
	return [...block.matchAll(/@property \{.+?\} \[?([A-Za-z0-9]+)/g)].map(
		(match) => match[1]!,
	);
}

const CONSTRUCTOR_FILES: Record<string, string> = {
	style: "Style",
	fill: "Fill",
	stroke: "Stroke",
	text: "Text",
	icon: "Icon",
	circle: "Circle",
	regularShape: "RegularShape",
};

/** Record every key `buildStyle` probes for a few seed styles. */
async function instrumentCanvasRuntime(olRoot: string): Promise<string[]> {
	try {
		const styleModule = (await import(
			pathToFileURL(join(olRoot, "render/canvas/style.js")).href
		)) as {
			buildStyle: (style: object, context: object) => unknown;
		};
		const expression = (await import(
			pathToFileURL(join(olRoot, "expr/expression.js")).href
		)) as {
			newParsingContext: () => object;
		};
		const probed = new Set<string>();
		const seeds: Array<Record<string, unknown>> = [
			{},
			{
				"fill-color": "red",
				"stroke-color": "red",
				"text-value": "x",
				"icon-src": "data:image/png;base64,iVBORw0KGgo=",
			},
			{
				"shape-points": 4,
				"shape-radius": 5,
				"fill-pattern-src": "data:image/png;base64,iVBORw0KGgo=",
			},
			{"circle-radius": 5},
		];
		for (const seed of seeds) {
			const proxy = new Proxy(seed, {
				has(target, key) {
					if (typeof key === "string") {
						probed.add(key);
					}
					return key in target;
				},
				get(target, key) {
					if (typeof key === "string") {
						probed.add(key);
					}
					return target[key as string];
				},
			});
			try {
				styleModule.buildStyle(proxy, expression.newParsingContext());
			} catch {
				// Seeds only need to reach the canvas flat-style builders.
			}
		}
		return [...probed]
			.filter((key) => /^[a-z]+(-[a-z0-9]+)+$|^z-index$/.test(key))
			.sort();
	} catch {
		return [];
	}
}

export async function snapshotOpenLayers(olRoot: string): Promise<OlSnapshot> {
	const root = realpathSync(olRoot);
	const flatJs = readFileSync(join(root, "style/flat.js"), "utf8");
	const flatDts = readFileSync(join(root, "style/flat.d.ts"), "utf8");
	const dtsTypes = parseFlatDts(flatDts);
	const keys = parseFlatJsDoc(flatJs);
	// z-index is documented once per typedef; keep the first occurrence.
	const unique = new Map<string, FlatKeyDoc>();
	for (const key of keys) {
		if (!unique.has(key.key)) {
			unique.set(key.key, {...key, dtsType: dtsTypes.get(key.key)});
		}
	}
	const constructorOptions: Record<string, string[]> = {};
	for (const [kind, file] of Object.entries(CONSTRUCTOR_FILES)) {
		constructorOptions[kind] = parseConstructorOptions(
			readFileSync(join(root, `style/${file}.js`), "utf8"),
		);
	}
	const pkg = JSON.parse(
		readFileSync(join(root, "package.json"), "utf8"),
	) as {version: string};
	return {
		root,
		version: pkg.version,
		flatJsSha256: sha256(flatJs),
		flatDtsSha256: sha256(flatDts),
		keys: [...unique.values()],
		runtimeKeys: await instrumentCanvasRuntime(root),
		constructorOptions,
	};
}

// ---------------------------------------------------------------------------
// Mapsight side
// ---------------------------------------------------------------------------

const MAPSIGHT_FILES = {
	mapDeclaration:
		"packages/vector-style-compiler/src/js/cssToRules/mapDeclaration.ts",
	declarationToStyle: "packages/lib-ol/src/js/style/declarationToStyle.ts",
	constructors:
		"packages/vector-style-compiler/src/js/helpers/createModulesMapFromDependencies.ts",
	metadata:
		"packages/vector-style-compiler/src/data/custom-css-properties.json",
	ideMetadata:
		"packages/vector-style-compiler/scripts/update-ide-metadata.mts",
};

export function snapshotMapsight(
	root: string,
	workingTree?: string,
): MapsightSnapshot {
	const read = (path: string) => readFileSync(join(root, path), "utf8");
	const files: MapsightSnapshot["files"] = {};
	for (const path of Object.values(MAPSIGHT_FILES)) {
		const content = read(path);
		const entry: {sha256: string; workingTreeDiffers?: boolean} = {
			sha256: sha256(content),
		};
		if (workingTree && existsSync(join(workingTree, path))) {
			entry.workingTreeDiffers =
				readFileSync(join(workingTree, path), "utf8") !== content;
		}
		files[path] = entry;
	}
	const mapDeclaration = read(MAPSIGHT_FILES.mapDeclaration);
	const declarationToStyle = read(MAPSIGHT_FILES.declarationToStyle);
	const constructors = read(MAPSIGHT_FILES.constructors);
	const arrayConst = (name: string) =>
		[
			...(
				new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(
					declarationToStyle,
				)?.[1] ?? ""
			).matchAll(/"([^"]+)"/g),
		].map((m) => m[1]!);
	const constructorsMap: Record<string, string> = {};
	for (const match of (
		/OL_IMPORT_PATH_BY_NAME[^{]*\{([\s\S]*?)\};/.exec(constructors)?.[1] ??
		""
	).matchAll(/(\w+):\s*"([^"]+)"/g)) {
		constructorsMap[match[1]!] = match[2]!;
	}
	const ideCaseAliases: Record<string, string> = {};
	for (const match of read(MAPSIGHT_FILES.ideMetadata).matchAll(
		/\["(\w+)", "(\w+)"\]/g,
	)) {
		ideCaseAliases[match[1]!] = match[2]!;
	}
	const switchKeys = [...declarationToStyle.matchAll(/case "(\w+)":/g)].map(
		(m) => m[1]!,
	);
	const parsedConverters: string[] = [];
	for (const [key, pattern] of [
		["scale", /parseScale\(/],
		["displacement", /case "displacement":[\s\S]{0,120}parseNumberPair\(/],
		["padding", /parsePadding\(/],
		["offset", /case "offset":[\s\S]{0,200}parseNumberPair\(/],
		["lineDash", /case "lineDash":/],
	] as const) {
		if (pattern.test(declarationToStyle)) {
			parsedConverters.push(key);
		}
	}
	const rawDocs = JSON.parse(read(MAPSIGHT_FILES.metadata)) as Array<{
		name: string;
		description: string;
		deprecated: boolean | string;
	}>;
	return {
		root,
		files,
		splitsOnDash: /declaration\.prop\.split\("-"\)/.test(mapDeclaration),
		switchKeys,
		imageTypes: arrayConst("IMAGE_TYPES"),
		noneAbleProps: arrayConst("NONE_ABLE_PROPS"),
		composedKeys: [
			...declarationToStyle.matchAll(/const (\w+) = style\.(\w+);/g),
		].map((m) => m[2]!),
		parsedConverters,
		constructorsMap,
		documentedNames: rawDocs.map(({name, description, deprecated}) => ({
			name,
			description,
			deprecated,
		})),
		ideCaseAliases,
	};
}

// ---------------------------------------------------------------------------
// Simulation of mapDeclaration + declarationToStyle
// ---------------------------------------------------------------------------

/** Effective constructor options a declarationToStyle switch case writes. */
const SWITCH_TARGETS: Record<string, string[]> = {
	sizeX: ["size"],
	sizeY: ["size"],
	imgSizeX: ["imgSize"],
	imgSizeY: ["imgSize"],
	anchorX: ["anchor", "anchorXUnits"],
	anchorY: ["anchor", "anchorYUnits"],
	offsetX: ["offset", "offsetX"],
	offsetY: ["offset", "offsetY"],
	colorRed: ["color"],
	colorGreen: ["color"],
	colorBlue: ["color"],
	colorAlpha: ["color"],
};

/**
 * Walk a compiled declaration path through declarationToStyle's rules:
 * root image types are gated by `image-type`; nested objects only recurse when
 * their key is in the constructors map; leaves either hit a switch case or are
 * passed to the constructor as-is.
 */
export function simulateRuntime(
	path: string[],
	ol: OlSnapshot,
	mapsight: MapsightSnapshot,
): RuntimeVerdict {
	const ctorMap = mapsight.constructorsMap;
	if (path[path.length - 1] === "value") {
		return {
			effect: "broken",
			constructorPath: path,
			detail: "The compiled `{value}` leaf marker collides with the `value` segment: the parent node is read as a leaf and its object is passed to the constructor.",
		};
	}
	let kind = "style";
	const walked: string[] = [];
	for (let index = 0; index < path.length; index++) {
		const segment = path[index]!;
		const last = index === path.length - 1;
		walked.push(segment);
		if (
			kind === "style" &&
			index === 0 &&
			["display", "geometry", "extrusion"].includes(segment)
		) {
			const exact =
				segment === "extrusion"
					? path.join("-") === "extrusion-height"
					: path.length === 1;
			return exact
				? {
						effect: "works",
						constructorPath: path,
						detail: "Mapsight-only control property (handled outside the OpenLayers constructors).",
					}
				: {
						effect: "inert",
						constructorPath: path,
						detail: "Not read by the Mapsight runtime.",
					};
		}
		if (
			kind === "style" &&
			index === 0 &&
			mapsight.imageTypes.includes(segment)
		) {
			if (segment === "image") {
				return path.join("-") === "image-type"
					? {
							effect: "works",
							constructorPath: path,
							detail: "`image-type` selects the point symbolizer.",
						}
					: {
							effect: "inert",
							constructorPath: path,
							detail: "declarationToStyle reads only `image.type` and then the root `circle`/`icon` namespace; anything else below `image` is ignored.",
						};
			}
			if (last) {
				return {
					effect: "inert",
					constructorPath: path,
					detail: "Value on the image namespace itself is ignored.",
				};
			}
			kind = segment;
			continue;
		}
		if (!last) {
			if (!(segment in ctorMap)) {
				return {
					effect: "unreachable",
					constructorPath: walked,
					detail: `"${segment}" is not in the compiled constructors map, so declarationToStyle never builds it.`,
				};
			}
			const options = ol.constructorOptions[kind] ?? [];
			const childOption = segment === "regularShape" ? "image" : segment;
			if (kind !== "style" && !options.includes(childOption)) {
				return {
					effect: "inert",
					constructorPath: walked,
					detail: `${CONSTRUCTOR_FILES[kind]} has no "${segment}" option.`,
				};
			}
			if (kind === "style" && segment === "regularShape") {
				kind = "regularShape";
				continue;
			}
			kind = segment;
			continue;
		}
		const targets = mapsight.switchKeys.includes(segment)
			? (SWITCH_TARGETS[segment] ?? [segment])
			: [segment];
		if (
			mapsight.composedKeys.includes(segment) &&
			(kind === "fill" || kind === "stroke")
		) {
			return {
				effect: "works",
				constructorPath: path,
				detail: "Mapsight paint extension composed into color/width.",
			};
		}
		const options = ol.constructorOptions[kind] ?? [];
		const missing = targets.filter((target) => !options.includes(target));
		const gated =
			path[0] === "icon" ||
			path[0] === "circle" ||
			path[0] === "regularShape";
		if (missing.length === targets.length) {
			return {
				effect: "inert",
				constructorPath: path,
				detail: `${CONSTRUCTOR_FILES[kind] ?? kind} has no "${targets.join("/")}" option; the value is passed and ignored.`,
			};
		}
		return {
			effect: gated ? "image-type-gated" : "works",
			constructorPath: path,
			detail: `${mapsight.switchKeys.includes(segment) ? "switch case -> " : ""}${CONSTRUCTOR_FILES[kind] ?? kind}.${targets.join("/")}${gated ? " (needs image-type)" : ""}`,
		};
	}
	return {
		effect: "inert",
		constructorPath: path,
		detail: "Namespace without a leaf.",
	};
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export type FlatKeyRow = FlatKeyDoc & {
	tableEntry: string | null;
	asIs: RuntimeVerdict;
	withStage1: RuntimeVerdict;
	prefixCollision: string[];
	valueShape: "ok" | "mismatch" | "converted";
	valueShapeNote?: string;
	legacySpellings: string[];
	canvasRuntimeReads: boolean;
};

export type LegacyRow = {
	name: string;
	source: "metadata" | "ide-alias" | "runtime-switch" | "table";
	classification: string;
	canonical: string | null;
	runtime: RuntimeVerdict;
	note: string;
};

export type DriftReport = {
	tool: string;
	ol: Omit<OlSnapshot, "keys" | "constructorOptions"> & {
		constructorOptions: Record<string, string[]>;
	};
	compareOl?: {
		version: string;
		root: string;
		flatJsSha256: string;
		addedKeys: string[];
		removedKeys: string[];
		typeChanges: Array<{key: string; from: string; to: string}>;
		runtimeKeysAdded: string[];
		runtimeKeysRemoved: string[];
	};
	mapsight: Omit<MapsightSnapshot, "documentedNames">;
	flatKeys: FlatKeyRow[];
	legacyNames: LegacyRow[];
	lossyPairs: Array<{legacy: string[]; flatKey: string; note: string}>;
	prefixCollisions: Array<{leaf: string; branch: string; evidence?: string}>;
	runtimeOnlyKeys: string[];
	notReadByCanvas: string[];
	tableCoverage: {unknownToTable: string[]; tableKeysMissingInOl: string[]};
	metadataIssues: Array<{name: string; issue: string}>;
	evidence: Array<{title: string; detail: string; ok: boolean}>;
	summary: Record<string, number>;
};

const SIZE_TYPES = /SizeExpression|NumberArrayExpression/;

function valueShape(
	doc: FlatKeyDoc,
	constructorKey: string | undefined,
	parsedConverters: string[],
): Pick<FlatKeyRow, "valueShape" | "valueShapeNote"> {
	const type = doc.jsdocType;
	if (SIZE_TYPES.test(type)) {
		if (constructorKey === "lineDash") {
			return {
				valueShape: "converted",
				valueShapeNote:
					'declarationToStyle splits "4, 4" or "4 4" into numbers.',
			};
		}
		if (constructorKey === "scale" && parsedConverters.includes("scale")) {
			return {
				valueShape: "converted",
				valueShapeNote:
					"declarationToStyle parses a number or two-value pair for scale.",
			};
		}
		if (
			constructorKey === "displacement" &&
			parsedConverters.includes("displacement")
		) {
			return {
				valueShape: "converted",
				valueShapeNote:
					"declarationToStyle parses a two-value number pair for displacement.",
			};
		}
		if (
			constructorKey === "padding" &&
			parsedConverters.includes("padding")
		) {
			return {
				valueShape: "converted",
				valueShapeNote:
					"declarationToStyle parses 1-4 CSS padding values into [top, right, bottom, left].",
			};
		}
		if (doc.key === "icon-offset" && parsedConverters.includes("offset")) {
			return {
				valueShape: "converted",
				valueShapeNote:
					'declarationToStyle parses "x y" directly into a number pair for icon-offset.',
			};
		}
		if (["icon-size", "icon-anchor", "icon-offset"].includes(doc.key)) {
			return {
				valueShape: "converted",
				valueShapeNote:
					'Runtime normalizer parses "x y" into the legacy X/Y halves.',
			};
		}
		if (/SizeExpression/.test(type) && !/NumberArray/.test(type)) {
			return {
				valueShape: "mismatch",
				valueShapeNote:
					'A single number works; a two-value size arrives as the string "x y".',
			};
		}
		return {
			valueShape: "mismatch",
			valueShapeNote:
				"Compiled values are strings or numbers; OpenLayers expects a number array.",
		};
	}
	if (/BooleanExpression/.test(type) && constructorKey !== "rotateWithView") {
		return {
			valueShape: "mismatch",
			valueShapeNote:
				'Passed through unconverted: the string "false" is truthy for the constructor.',
		};
	}
	return {valueShape: "ok"};
}

export async function buildDriftReport(options: {
	olRoot: string;
	compareOlRoot?: string;
	mapsightRoot: string;
	mapsightWorkingTree?: string;
	evidence?: DriftReport["evidence"];
	collisionEvidence?: Record<string, string>;
}): Promise<DriftReport> {
	const ol = await snapshotOpenLayers(options.olRoot);
	const mapsight = snapshotMapsight(
		options.mapsightRoot,
		options.mapsightWorkingTree,
	);
	const table = canonicalFlatKeys();
	const tableByKey = new Map(table.map((entry) => [entry.flatKey, entry]));
	const olKeys = ol.keys.map((key) => key.key);
	const collisions = prefixCollisions(olKeys);

	const flatKeys: FlatKeyRow[] = ol.keys.map((doc) => {
		const segments = doc.key.split("-");
		const entry = tableByKey.get(doc.key);
		const stage1 = canonicalToConstructorSegments(segments);
		const legacySpellings: string[] = [];
		if (entry) {
			const legacy = entry.constructorPath.join("-");
			if (legacy !== doc.key) {
				legacySpellings.push(legacy);
			}
		}
		for (const spec of LEGACY_KEYS) {
			if (spec.pair?.flatKey === doc.key) {
				legacySpellings.push(`icon-${spec.key}`);
			}
		}
		return {
			...doc,
			tableEntry: entry ? entry.constructorPath.join(".") : null,
			asIs: simulateRuntime(segments, ol, mapsight),
			withStage1: simulateRuntime(stage1, ol, mapsight),
			prefixCollision: collisions
				.filter((c) => c.leaf === doc.key || c.branch === doc.key)
				.map((c) => (c.leaf === doc.key ? c.branch : c.leaf)),
			...valueShape(
				doc,
				entry?.constructorPath.at(-1),
				mapsight.parsedConverters,
			),
			legacySpellings,
			canvasRuntimeReads: ol.runtimeKeys.includes(doc.key),
		};
	});

	// Legacy vocabulary: documented names, IDE case aliases, runtime switch keys and table spellings.
	const names = new Map<string, LegacyRow["source"]>();
	for (const doc of mapsight.documentedNames) {
		names.set(doc.name, "metadata");
	}
	for (const doc of mapsight.documentedNames) {
		const variant = doc.name
			.split("-")
			.map((segment) => mapsight.ideCaseAliases[segment] ?? segment)
			.join("-");
		if (!names.has(variant)) {
			names.set(variant, "ide-alias");
		}
	}
	const addTable = (kind: Kind, prefix: string[]) => {
		const spec = KINDS[kind];
		for (const leaf of spec.leaves) {
			const legacy = [...prefix, leaf.key].join("-");
			if (leaf.flat.join("-") !== leaf.key && !names.has(legacy)) {
				names.set(legacy, "table");
			}
		}
		for (const child of spec.children) {
			addTable(child.kind, [...prefix, child.key]);
		}
	};
	addTable("style", []);
	for (const spec of LEGACY_KEYS) {
		const kinds = spec.kinds === "root" ? [] : spec.kinds;
		for (const kind of kinds) {
			const name = `${kind}-${spec.key}`;
			if (!names.has(name)) {
				names.set(
					name,
					mapsight.switchKeys.includes(spec.key)
						? "runtime-switch"
						: "table",
				);
			}
		}
	}

	const legacyNames: LegacyRow[] = [...names.entries()]
		.map(([name, source]) => {
			const segments = name.split("-");
			const resolution = resolvePath(segments);
			const statuses = resolution.steps.map((step) => step.status);
			const classification =
				statuses.find((status) => status !== "identity") ?? "identity";
			const canonicalParts: string[] = [];
			let canonicalOk = true;
			for (const step of resolution.steps) {
				if (step.canonical) {
					canonicalParts.push(...step.canonical);
				} else {
					canonicalOk = false;
				}
			}
			const note = resolution.steps
				.map(
					(step) =>
						step.legacy?.note ??
						(step.aliasOf
							? `Runtime reads "${step.aliasOf}" only.`
							: ""),
				)
				.filter(Boolean)
				.join(" ");
			return {
				name,
				source,
				classification,
				canonical: canonicalOk ? canonicalParts.join("-") : null,
				runtime: simulateRuntime(segments, ol, mapsight),
				note,
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	const metadataIssues: DriftReport["metadataIssues"] = [];
	for (const doc of mapsight.documentedNames) {
		const row = legacyNames.find(
			(candidate) => candidate.name === doc.name,
		)!;
		if (
			row.runtime.effect === "inert" ||
			row.runtime.effect === "unreachable" ||
			row.classification === "unknown" ||
			row.classification === "inert-alias"
		) {
			metadataIssues.push({
				name: doc.name,
				issue: `Documented as a property, but ${
					row.classification === "inert-alias"
						? "the case-sensitive runtime never reads this spelling"
						: row.runtime.detail
				}${row.canonical ? ` Canonical: ${row.canonical}.` : ""}`,
			});
		}
	}

	const tableKeys = table.map((entry) => entry.flatKey);
	const {documentedNames: _documented, ...mapsightWithoutDocs} = mapsight;
	const report: DriftReport = {
		tool: "@mapsight/flat-style-migrator drift-checker",
		ol: {
			root: ol.root,
			version: ol.version,
			flatJsSha256: ol.flatJsSha256,
			flatDtsSha256: ol.flatDtsSha256,
			runtimeKeys: ol.runtimeKeys,
			constructorOptions: ol.constructorOptions,
		},
		mapsight: mapsightWithoutDocs,
		flatKeys,
		legacyNames,
		lossyPairs: [
			{
				legacy: ["icon-sizeX", "icon-sizeY"],
				flatKey: "icon-size",
				note: LEGACY_KEYS.find((s) => s.key === "sizeX")!.note,
			},
			{
				legacy: ["icon-anchorX", "icon-anchorY"],
				flatKey:
					"icon-anchor (+ icon-anchor-x-units / icon-anchor-y-units)",
				note: LEGACY_KEYS.find((s) => s.key === "anchorX")!.note,
			},
			{
				legacy: ["icon-offsetX", "icon-offsetY"],
				flatKey: "icon-offset",
				note: LEGACY_KEYS.find((s) => s.key === "offsetX")!.note,
			},
			{
				legacy: ["icon-imgSizeX", "icon-imgSizeY"],
				flatKey: "(none: imgSize removed from OpenLayers)",
				note: LEGACY_KEYS.find((s) => s.key === "imgSizeX")!.note,
			},
			{
				legacy: [
					"*-colorRed",
					"*-colorGreen",
					"*-colorBlue",
					"*-colorAlpha",
				],
				flatKey: "*-color (RGBA array)",
				note: "Channels can come from different rules; composing them statically is not provable.",
			},
		],
		prefixCollisions: collisions.map((collision) => ({
			...collision,
			evidence:
				options.collisionEvidence?.[
					`${collision.leaf}|${collision.branch}`
				],
		})),
		runtimeOnlyKeys: ol.runtimeKeys.filter((key) => !olKeys.includes(key)),
		notReadByCanvas: olKeys.filter((key) => !ol.runtimeKeys.includes(key)),
		tableCoverage: {
			unknownToTable: olKeys.filter((key) => !tableByKey.has(key)),
			tableKeysMissingInOl: tableKeys.filter(
				(key) => !olKeys.includes(key) && !ol.runtimeKeys.includes(key),
			),
		},
		metadataIssues,
		evidence: options.evidence ?? [],
		summary: {},
	};

	if (options.compareOlRoot) {
		const other = await snapshotOpenLayers(options.compareOlRoot);
		const otherKeys = new Map(other.keys.map((key) => [key.key, key]));
		const ownKeys = new Map(ol.keys.map((key) => [key.key, key]));
		report.compareOl = {
			version: other.version,
			root: other.root,
			flatJsSha256: other.flatJsSha256,
			addedKeys: [...otherKeys.keys()].filter((key) => !ownKeys.has(key)),
			removedKeys: [...ownKeys.keys()].filter(
				(key) => !otherKeys.has(key),
			),
			typeChanges: [...ownKeys.values()]
				.filter(
					(key) =>
						otherKeys.has(key.key) &&
						otherKeys.get(key.key)!.dtsType !== key.dtsType,
				)
				.map((key) => ({
					key: key.key,
					from: key.dtsType ?? "",
					to: otherKeys.get(key.key)!.dtsType ?? "",
				})),
			runtimeKeysAdded: other.runtimeKeys.filter(
				(key) => !ol.runtimeKeys.includes(key),
			),
			runtimeKeysRemoved: ol.runtimeKeys.filter(
				(key) => !other.runtimeKeys.includes(key),
			),
		};
	}

	const count = (predicate: (row: FlatKeyRow) => boolean) =>
		flatKeys.filter(predicate).length;
	report.summary = {
		flatKeys: flatKeys.length,
		worksAsIs: count(
			(row) =>
				row.asIs.effect === "works" ||
				row.asIs.effect === "image-type-gated",
		),
		inertAsIs: count((row) => row.asIs.effect === "inert"),
		unreachableAsIs: count((row) => row.asIs.effect === "unreachable"),
		brokenAsIs: count((row) => row.asIs.effect === "broken"),
		worksWithStage1: count(
			(row) =>
				row.withStage1.effect === "works" ||
				row.withStage1.effect === "image-type-gated",
		),
		valueShapeMismatches: count((row) => row.valueShape === "mismatch"),
		prefixCollisions: collisions.length,
		legacyNames: legacyNames.length,
		inertLegacyNames: legacyNames.filter(
			(row) => row.runtime.effect === "inert",
		).length,
		metadataIssues: metadataIssues.length,
		unknownToTable: report.tableCoverage.unknownToTable.length,
		runtimeOnlyKeys: report.runtimeOnlyKeys.length,
	};
	return report;
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

const EFFECT_LABEL: Record<RuntimeVerdict["effect"], string> = {
	works: "works",
	"image-type-gated": "works (image-type)",
	inert: "**inert**",
	unreachable: "**unreachable**",
	broken: "**broken**",
};

export function driftMarkdown(report: DriftReport): string {
	const lines: string[] = [];
	const cell = (text: string) =>
		text.replace(/\|/g, "\\|").replace(/\n/g, " ");
	lines.push("# OpenLayers flat-style drift report", "");
	lines.push(
		`OpenLayers **${report.ol.version}** at \`${report.ol.root}\` (flat.js sha256 \`${report.ol.flatJsSha256.slice(0, 16)}\`).`,
	);
	if (report.compareOl) {
		const c = report.compareOl;
		lines.push(
			`Compared with **${c.version}** (\`${c.root}\`): ${c.addedKeys.length} keys added, ${c.removedKeys.length} removed, ${c.typeChanges.length} d.ts type changes, canvas runtime keys +${c.runtimeKeysAdded.length}/-${c.runtimeKeysRemoved.length}.`,
		);
	}
	lines.push(
		`Mapsight sources: \`${report.mapsight.root}\`. mapDeclaration splits on \`-\`: ${report.mapsight.splitsOnDash ? "yes" : "no"}. Constructors map: ${Object.keys(report.mapsight.constructorsMap).join(", ")}.`,
		"",
	);
	lines.push("## Summary", "");
	lines.push("| Metric | Count |", "| --- | ---: |");
	for (const [key, value] of Object.entries(report.summary)) {
		lines.push(`| ${key} | ${value} |`);
	}
	if (report.evidence.length > 0) {
		lines.push("", "## Evidence from the real compiler and runtime", "");
		for (const item of report.evidence) {
			lines.push(
				`- ${item.ok ? "PASS" : "FAIL"} **${item.title}** — ${item.detail}`,
			);
		}
	}
	lines.push("", "## Flat-style key matrix", "");
	lines.push(
		"Columns: what the Mapsight runtime does with the canonical key **today** (compiled as-is) and **with Stage 1** normalization; value shape; prefix collisions; whether the OpenLayers canvas flat runtime reads the key.",
		"",
	);
	lines.push(
		"| Flat key | Type | Today | With Stage 1 | Value shape | Prefix collision | Legacy spelling | Canvas |",
		"| --- | --- | --- | --- | --- | --- | --- | :---: |",
	);
	for (const row of report.flatKeys) {
		lines.push(
			`| \`${row.key}\` | ${cell(row.jsdocType)} | ${EFFECT_LABEL[row.asIs.effect]} | ${EFFECT_LABEL[row.withStage1.effect]} | ${row.valueShape}${row.valueShapeNote ? ` — ${cell(row.valueShapeNote)}` : ""} | ${row.prefixCollision.map((key) => `\`${key}\``).join(", ")} | ${row.legacySpellings.map((key) => `\`${key}\``).join(", ")} | ${row.canvasRuntimeReads ? "yes" : row.webglOnly ? "WebGL" : "-"} |`,
		);
	}
	lines.push("", "## Legacy names", "");
	lines.push(
		"| Name | Source | Classification | Canonical | Runtime today | Note |",
		"| --- | --- | --- | --- | --- | --- |",
	);
	for (const row of report.legacyNames.filter(
		(r) =>
			r.classification !== "identity" && r.classification !== "canonical",
	)) {
		lines.push(
			`| \`${row.name}\` | ${row.source} | ${row.classification} | ${row.canonical ? `\`${row.canonical}\`` : "-"} | ${EFFECT_LABEL[row.runtime.effect]}: ${cell(row.runtime.detail)} | ${cell(row.note)} |`,
		);
	}
	lines.push("", "## Lossy pairs (never merged automatically)", "");
	lines.push("| Legacy | Flat | Why |", "| --- | --- | --- |");
	for (const pair of report.lossyPairs) {
		lines.push(
			`| ${pair.legacy.map((key) => `\`${key}\``).join(" + ")} | \`${pair.flatKey}\` | ${cell(pair.note)} |`,
		);
	}
	lines.push("", "## Prefix collisions in `mapDeclaration`", "");
	lines.push(
		"One flat key is a `-` prefix of another, so the compiled tree needs the shorter one as a leaf and as a branch at the same time.",
		"",
	);
	lines.push("| Leaf | Branch | Compiler evidence |", "| --- | --- | --- |");
	for (const collision of report.prefixCollisions) {
		lines.push(
			`| \`${collision.leaf}\` | \`${collision.branch}\` | ${cell(collision.evidence ?? "")} |`,
		);
	}
	lines.push("", "## Metadata issues (`custom-css-properties.json`)", "");
	if (report.metadataIssues.length === 0) {
		lines.push("None.");
	} else {
		for (const issue of report.metadataIssues) {
			lines.push(`- \`${issue.name}\`: ${issue.issue}`);
		}
	}
	lines.push("", "## OpenLayers-internal drift", "");
	lines.push(
		`- Read by the canvas flat runtime but missing from the \`flat.js\` typedefs: ${report.runtimeOnlyKeys.map((key) => `\`${key}\``).join(", ") || "none"}.`,
	);
	lines.push(
		`- Documented but not read by the canvas runtime (WebGL-only or unused): ${report.notReadByCanvas.map((key) => `\`${key}\``).join(", ") || "none"}.`,
	);
	lines.push(
		`- Keys the property table does not cover (no Mapsight runtime equivalent): ${report.tableCoverage.unknownToTable.map((key) => `\`${key}\``).join(", ") || "none"}.`,
	);
	lines.push(
		`- Table keys absent from this OpenLayers version: ${report.tableCoverage.tableKeysMissingInOl.map((key) => `\`${key}\``).join(", ") || "none"}.`,
	);
	if (report.compareOl) {
		const c = report.compareOl;
		lines.push("", `### ${report.ol.version} -> ${c.version}`, "");
		lines.push(
			`- Added: ${c.addedKeys.join(", ") || "none"}; removed: ${c.removedKeys.join(", ") || "none"}.`,
		);
		lines.push(
			`- d.ts type changes: ${c.typeChanges.length === 0 ? "none" : c.typeChanges.map((t) => `\`${t.key}\` ${t.from} -> ${t.to}`).join("; ")}.`,
		);
		lines.push(
			`- Canvas runtime keys added/removed: ${[...c.runtimeKeysAdded.map((k) => `+${k}`), ...c.runtimeKeysRemoved.map((k) => `-${k}`)].join(", ") || "none"}.`,
		);
	}
	return `${lines.join("\n")}\n`;
}
