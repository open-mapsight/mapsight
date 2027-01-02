/**
 * Resolve a declaration path (`prop.split("-")`, including the namespace
 * prefix of Sass nested property blocks) against the property table.
 */
import {
	KINDS,
	type Kind,
	type LegacyKeySpec,
	legacyKeySpec,
} from "./property-table.ts";

export type StepStatus =
	/** Spelled like the canonical flat key, which equals the constructor key (`color`). */
	| "identity"
	/** Canonical flat spelling that differs from the constructor key (`offset-x`). */
	| "canonical"
	/** Legacy constructor spelling with a canonical flat replacement (`offsetX`). */
	| "legacy"
	/** Legacy X/Y half of an OpenLayers array option (`sizeX`). */
	| "legacy-pair"
	/** Legacy key OpenLayers 10 ignores (`snapToPixel`). */
	| "legacy-inert"
	/** Mapsight extension composed at runtime (`opacity`, `colorRed`). */
	| "composed"
	/** Mapsight-only control property (`image-type`, `geometry`). */
	| "mapsight-only"
	/** Lower-case spelling the case-sensitive runtime never reads (`offsetx`). */
	| "inert-alias"
	| "unknown";

export type Step = {
	/** Source segment range [from, to). */
	from: number;
	to: number;
	status: StepStatus;
	/** Kind the step was resolved in. */
	kind: Kind;
	/** Constructor option or child key. */
	constructorKey?: string;
	/** Canonical flat segments for this step (for identity/canonical/legacy). */
	canonical?: string[];
	child?: boolean;
	legacy?: LegacyKeySpec;
	aliasOf?: string;
};

export type Resolution = {
	steps: Step[];
	/** Ends on a constructor leaf (not a namespace). */
	leaf: boolean;
	/** Kind of the deepest namespace reached. */
	kind: Kind;
};

/** Mapsight-only root properties and the exact remainder each one takes. */
const ROOT_MAPSIGHT_ONLY = new Map<string, string[]>([
	["image", ["type"]],
	["geometry", []],
	["display", []],
	["extrusion", ["height"]],
]);

const LEGACY_CASE_KEYS = [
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

function matches(segments: string[], at: number, flat: string[]): boolean {
	if (at + flat.length > segments.length) {
		return false;
	}
	return flat.every((segment, index) => segments[at + index] === segment);
}

function legacyOrLeafIn(kind: Kind, key: string): boolean {
	const spec = KINDS[kind];
	return (
		spec.leaves.some((l) => l.key === key) ||
		spec.children.some((c) => c.key === key) ||
		legacyKeySpec(kind, key) !== undefined
	);
}

export function resolvePath(
	segments: string[],
	startKind: Kind = "style",
): Resolution {
	const steps: Step[] = [];
	let kind: Kind = startKind;
	let index = 0;
	let leaf = false;

	while (index < segments.length) {
		const spec = KINDS[kind];
		const segment = segments[index]!;

		type Candidate = {length: number; step: Step; next?: Kind};
		const candidates: Candidate[] = [];
		for (const child of spec.children) {
			if (child.key === segment) {
				const identity = child.flat.join("-") === child.key;
				candidates.push({
					length: 1,
					step: {
						from: index,
						to: index + 1,
						status: identity ? "identity" : "legacy",
						kind,
						constructorKey: child.key,
						canonical: child.flat,
						child: true,
					},
					next: child.kind,
				});
			}
			if (
				child.flat.join("-") !== child.key &&
				matches(segments, index, child.flat)
			) {
				candidates.push({
					length: child.flat.length,
					step: {
						from: index,
						to: index + child.flat.length,
						status: "canonical",
						kind,
						constructorKey: child.key,
						canonical: child.flat,
						child: true,
					},
					next: child.kind,
				});
			}
		}
		for (const leafSpec of spec.leaves) {
			if (leafSpec.key === segment) {
				const identity = leafSpec.flat.join("-") === leafSpec.key;
				candidates.push({
					length: 1,
					step: {
						from: index,
						to: index + 1,
						status: identity ? "identity" : "legacy",
						kind,
						constructorKey: leafSpec.key,
						canonical: leafSpec.flat,
					},
				});
			}
			if (
				leafSpec.flat.join("-") !== leafSpec.key &&
				matches(segments, index, leafSpec.flat)
			) {
				candidates.push({
					length: leafSpec.flat.length,
					step: {
						from: index,
						to: index + leafSpec.flat.length,
						status: "canonical",
						kind,
						constructorKey: leafSpec.key,
						canonical: leafSpec.flat,
					},
				});
			}
		}
		// Prefer the longest match that consumes the whole remainder (leaves must end the path).
		candidates.sort((a, b) => b.length - a.length);
		const chosen =
			candidates.find(
				(candidate) =>
					candidate.next !== undefined ||
					index + candidate.length === segments.length,
			) ?? candidates[0];

		if (chosen) {
			steps.push(chosen.step);
			index += chosen.length;
			if (chosen.next) {
				kind = chosen.next;
				leaf = false;
				continue;
			}
			leaf = true;
			if (index < segments.length) {
				steps.push({
					from: index,
					to: segments.length,
					status: "unknown",
					kind,
				});
				index = segments.length;
				leaf = false;
			}
			break;
		}

		const legacy = legacyKeySpec(kind, segment);
		if (legacy && kind === "style" && ROOT_MAPSIGHT_ONLY.has(segment)) {
			const remainder = ROOT_MAPSIGHT_ONLY.get(segment)!;
			if (
				segments.length - index - 1 !== remainder.length ||
				!matches(segments, index + 1, remainder)
			) {
				steps.push({
					from: index,
					to: segments.length,
					status: "unknown",
					kind,
				});
				index = segments.length;
				break;
			}
			steps.push({
				from: index,
				to: segments.length,
				status: "mapsight-only",
				kind,
				constructorKey: segment,
				legacy,
			});
			index = segments.length;
			leaf = true;
			break;
		}
		if (legacy) {
			const status: StepStatus =
				legacy.classification === "pair"
					? "legacy-pair"
					: legacy.classification === "inert"
						? "legacy-inert"
						: legacy.classification === "composed"
							? "composed"
							: "mapsight-only";
			steps.push({
				from: index,
				to: index + 1,
				status,
				kind,
				constructorKey: segment,
				legacy,
			});
			index += 1;
			leaf = index === segments.length;
			if (!leaf) {
				steps.push({
					from: index,
					to: segments.length,
					status: "unknown",
					kind,
				});
				index = segments.length;
			}
			break;
		}

		const lower = segment.toLowerCase();
		const aliasTarget =
			lower === segment
				? [
						...spec.leaves.map((l) => l.key),
						...spec.children.map((c) => c.key),
						...LEGACY_CASE_KEYS,
					].find(
						(key) =>
							key !== segment &&
							key.toLowerCase() === lower &&
							legacyOrLeafIn(kind, key),
					)
				: undefined;
		if (aliasTarget) {
			steps.push({
				from: index,
				to: segments.length,
				status: "inert-alias",
				kind,
				aliasOf: aliasTarget,
			});
			index = segments.length;
			break;
		}

		steps.push({
			from: index,
			to: segments.length,
			status: "unknown",
			kind,
		});
		index = segments.length;
	}

	return {steps, leaf, kind};
}

/**
 * Compile-time canonicalization: replace canonical flat steps with their
 * constructor keys (`text-offset-x` -> `text`, `offsetX`). Legacy, unknown and
 * Mapsight-only segments are returned unchanged. Returns the input array when
 * nothing changes.
 */
export function canonicalToConstructorSegments(segments: string[]): string[] {
	const {steps} = resolvePath(segments);
	if (!steps.some((step) => step.status === "canonical")) {
		return segments;
	}
	const result: string[] = [];
	for (const step of steps) {
		if (step.status === "canonical") {
			result.push(step.constructorKey!);
		} else {
			result.push(...segments.slice(step.from, step.to));
		}
	}
	return result;
}

/** Canonical flat spelling for a resolvable path, or null when a step has none. */
export function canonicalSegments(segments: string[]): string[] | null {
	const {steps} = resolvePath(segments);
	const result: string[] = [];
	for (const step of steps) {
		if (!step.canonical) {
			return null;
		}
		result.push(...step.canonical);
	}
	return result;
}
