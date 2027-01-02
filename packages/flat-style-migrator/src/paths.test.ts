import {describe, expect, it} from "vitest";

import {
	canonicalSegments,
	canonicalToConstructorSegments,
	resolvePath,
} from "./paths.ts";
import {
	LEGACY_KEYS,
	canonicalFlatKeys,
	flatKeyToConstructorPath,
	prefixCollisions,
} from "./property-table.ts";

const statuses = (path: string) =>
	resolvePath(path.split("-")).steps.map((step) => step.status);

describe("resolvePath", () => {
	it.each([
		["zIndex", ["legacy"]],
		["z-index", ["canonical"]],
		["text-offsetX", ["identity", "legacy"]],
		["text-offset-x", ["identity", "canonical"]],
		["text-offsetx", ["identity", "inert-alias"]],
		["text-value", ["identity", "canonical"]],
		["stroke-line-dash", ["identity", "canonical"]],
		["icon-sizeX", ["identity", "legacy-pair"]],
		["icon-snapToPixel", ["identity", "legacy-inert"]],
		["fill-opacity", ["identity", "composed"]],
		["image-type", ["mapsight-only"]],
		["shape-radius", ["canonical", "identity"]],
		["regularShape-radius", ["legacy", "identity"]],
	])("%s -> %j", (path, expected) => {
		expect(statuses(path)).toEqual(expected);
	});

	it("does not mistake DOM properties for the Mapsight image root", () => {
		expect(statuses("image-rendering")).toEqual(["unknown"]);
		expect(statuses("display")).toEqual(["mapsight-only"]);
	});

	it("maps canonical segments back to constructor keys", () => {
		expect(canonicalToConstructorSegments(["text", "offset", "x"])).toEqual(
			["text", "offsetX"],
		);
		expect(canonicalToConstructorSegments(["z", "index"])).toEqual([
			"zIndex",
		]);
		expect(canonicalToConstructorSegments(["shape", "radius"])).toEqual([
			"regularShape",
			"radius",
		]);
		const untouched = ["stroke", "color"];
		expect(canonicalToConstructorSegments(untouched)).toBe(untouched);
	});

	it("maps legacy segments to the canonical flat key", () => {
		expect(canonicalSegments(["text", "textAlign"])).toEqual([
			"text",
			"align",
		]);
		expect(canonicalSegments(["stroke", "lineDashOffset"])).toEqual([
			"stroke",
			"line",
			"dash",
			"offset",
		]);
		expect(canonicalSegments(["icon", "sizeX"])).toBeNull();
	});
});

describe("property table", () => {
	const flatKeys = canonicalFlatKeys().map((entry) => entry.flatKey);

	it("has unique canonical flat keys", () => {
		expect(new Set(flatKeys).size).toBe(flatKeys.length);
	});

	it("resolves every canonical key as a leaf without legacy steps", () => {
		for (const key of flatKeys) {
			const resolution = resolvePath(key.split("-"));
			expect(resolution.leaf, key).toBe(true);
			expect(
				resolution.steps.every(
					(step) =>
						step.status === "identity" ||
						step.status === "canonical",
				),
				key,
			).toBe(true);
		}
	});

	it("maps canonical flat keys to constructor paths", () => {
		expect(flatKeyToConstructorPath("text-background-fill-color")).toEqual({
			flatKey: "text-background-fill-color",
			constructorPath: ["text", "backgroundFill", "color"],
			type: "color",
		});
		expect(flatKeyToConstructorPath("fill-pattern-src")).toBeNull();
	});

	it("resolves every legacy key spec", () => {
		let checked = 0;
		const rootRemainders: Record<string, string[]> = {
			image: ["type"],
			extrusion: ["height"],
		};
		for (const spec of LEGACY_KEYS) {
			const kinds =
				spec.kinds === "root" ? (["style"] as const) : spec.kinds;
			for (const kind of kinds) {
				const prefix =
					kind === "style"
						? []
						: [kind === "regularShape" ? "shape" : kind];
				const remainder =
					spec.kinds === "root"
						? (rootRemainders[spec.key] ?? [])
						: [];
				const resolution = resolvePath([
					...prefix,
					spec.key,
					...remainder,
				]);
				const last = resolution.steps.at(-1);
				expect(
					last &&
						last.status !== "unknown" &&
						last.status !== "inert-alias",
					`${kind}.${spec.key}`,
				).toBe(true);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(20);
	});

	it("finds leaf/branch prefix collisions that mapDeclaration cannot represent", () => {
		const pairs = prefixCollisions(flatKeys).map(
			({leaf, branch}) => `${leaf}|${branch}`,
		);
		expect(pairs).toContain("stroke-line-dash|stroke-line-dash-offset");
		expect(pairs).toContain("icon-anchor|icon-anchor-origin");
		expect(pairs).toContain("icon-offset|icon-offset-origin");
	});
});
