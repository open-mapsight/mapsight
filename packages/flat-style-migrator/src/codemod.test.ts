import {existsSync, readFileSync} from "node:fs";
import {join, resolve} from "node:path";

import compileMapsightVectorStyle from "@mapsight/vector-style-compiler";
import {describe, expect, it} from "vitest";

import {canonicalizeFlatStyleCss, migrateScss, roundTrip} from "./codemod.ts";
import {listScss} from "./migration-report.ts";

const SAMPLE = `// header comment
@use "sass:math";
$w: 2;

@mixin casing($width) {
	stroke: {
		color: #1b4965;
		width: $width;
		lineCap: butt;
	}
}

#a {
	zIndex: 1; /* keep me */
	@include casing(math.div(8, 2));
	regularShape: {
		points: 4;
		radius: 6;
		rotateWithView: true;
	}
	text: {
		text: attr(name);
		textAlign: left;
		offsetY:   -8;
	}

	[state="select"] {
		stroke-lineDash: 4, 4;
	}
}
`;

describe("migrateScss", () => {
	const result = migrateScss(SAMPLE, {file: "sample.scss"});

	it("renames only property names and keeps everything else byte-for-byte", () => {
		const expected = SAMPLE.replace("lineCap: butt", "line-cap: butt")
			.replace("zIndex: 1", "z-index: 1")
			.replace("regularShape: {", "shape: {")
			.replace("rotateWithView: true", "rotate-with-view: true")
			.replace("text: attr(name)", "value: attr(name)")
			.replace("textAlign: left", "align: left")
			.replace("offsetY:   -8", "offset-y:   -8")
			.replace("stroke-lineDash: 4, 4", "stroke-line-dash: 4, 4");
		expect(result.output).toBe(expected);
		expect(result.status).toBe("migrated");
		expect(
			result.changes.map((change) => `${change.from}>${change.to}`),
		).toEqual([
			"lineCap>line-cap",
			"zIndex>z-index",
			"regularShape:>shape:",
			"rotateWithView>rotate-with-view",
			"text>value",
			"textAlign>align",
			"offsetY>offset-y",
			"stroke-lineDash>stroke-line-dash",
		]);
	});

	it("marks renames that need the compile-time pre-pass", () => {
		expect(
			result.changes
				.filter((change) => change.compileStageOnly)
				.map((change) => change.from),
		).toEqual(["regularShape:", "text"]);
	});

	it("is idempotent", () => {
		const again = migrateScss(result.output);
		expect(again.output).toBe(result.output);
		expect(again.changes).toEqual([]);
		expect(again.status).toBe("clean");
	});

	it("flags lossy pairs, dynamic names and inert aliases without touching them", () => {
		const source =
			"#a {\n\ticon-sizeX: 3;\n\t#{$p}-offsetX: 1;\n\ttext-offsetx: 4;\n\ticon-snapToPixel: true;\n\tzIndex: 2;\n}\n";
		const flagged = migrateScss(source);
		expect(flagged.status).toBe("needs-review");
		expect(flagged.output).toBe(source.replace("zIndex: 2", "z-index: 2"));
		expect(
			flagged.flags
				.filter((flag) => flag.severity === "review")
				.map((flag) => `${flag.code}@${flag.line}`),
		).toEqual([
			"lossy-pair@2",
			"dynamic-property@3",
			"inert-alias@4",
			"legacy-inert@5",
		]);
	});

	it("suggests a pair merge only when both halves sit in one block", () => {
		const both = migrateScss(
			"#a {\n\ticon: {\n\t\tanchorX: 4px;\n\t\tanchorY: 40px;\n\t}\n}\n",
		);
		expect(
			both.flags.every((flag) =>
				flag.suggestion?.startsWith("anchor: 4px 40px;"),
			),
		).toBe(true);
		expect(both.output).toContain("anchorX: 4px;");
		const split = migrateScss(
			"#a { icon-anchorX: 4px; } #a [x] { icon-anchorY: 2px; }",
		);
		expect(
			split.flags.every(
				(flag) => flag.code === "lossy-pair" && !flag.suggestion,
			),
		).toBe(true);
	});

	it("with stage runtime leaves compile-stage-only renames alone and flags them", () => {
		const runtime = migrateScss(
			"#a { text-text: x; stroke-lineDashOffset: 2; regularShape: { points: 4; } zIndex: 1; }",
			{stage: "runtime"},
		);
		expect(runtime.output).toBe(
			"#a { text-text: x; stroke-lineDashOffset: 2; regularShape: { points: 4; } z-index: 1; }",
		);
		expect(
			runtime.flags
				.filter((flag) => flag.severity === "review")
				.map((flag) => flag.code),
		).toEqual([
			"requires-compile-stage",
			"requires-compile-stage",
			"requires-compile-stage",
		]);
	});

	it("ignores ordinary CSS and pseudo-class selectors", () => {
		expect(migrateScss(".btn { color: red; display: none; }").status).toBe(
			"not-vector-style",
		);
		const mixed = migrateScss(
			"#a { zIndex: 1; }\na:hover { color: red; }\n.x { image-rendering: pixelated; }\n",
		);
		expect(mixed.output).toBe(
			"#a { z-index: 1; }\na:hover { color: red; }\n.x { image-rendering: pixelated; }\n",
		);
	});

	it("reports parse errors without throwing", () => {
		const invalid = migrateScss("#a { zIndex: 1;");
		expect(invalid.status).toBe("parse-error");
		expect(invalid.error).toBeTruthy();
		expect(invalid.output).toBe("#a { zIndex: 1;");
	});

	it("round-trips the PostCSS-SCSS AST byte-for-byte", () => {
		expect(roundTrip(SAMPLE)).toBe(SAMPLE);
	});
});

describe("compile-time equivalence with @mapsight/vector-style-compiler", () => {
	const LEGACY_CSS = `#poi {
  zIndex: 4;
  image-type: regularShape;
  regularShape-points: 5;
  regularShape-radius: 9;
  regularShape-fill-color: #2a9d8f;
  regularShape-stroke-color: #1b4965;
  regularShape-stroke-lineCap: round;
  regularShape-stroke-lineDash: 4, 4;
  regularShape-stroke-lineDashOffset: 2;
  text-text: attr(label);
  text-font: bold 12px sans-serif;
  text-textAlign: left;
  text-textBaseline: bottom;
  text-offsetX: 6;
  text-offsetY: -4;
}
#poi [state="select"] {
  stroke-color: #e76f51;
  stroke-lineDash: 6, 3;
  stroke-lineDashOffset: 1;
}
`;

	const FLAT_CSS = `#poi {
  z-index: 4;
  image-type: regularShape;
  shape-points: 5;
  shape-radius: 9;
  shape-fill-color: #2a9d8f;
  shape-stroke-color: #1b4965;
  shape-stroke-line-cap: round;
  shape-stroke-line-dash: 4, 4;
  shape-stroke-line-dash-offset: 2;
  text-value: attr(label);
  text-font: bold 12px sans-serif;
  text-align: left;
  text-baseline: bottom;
  text-offset-x: 6;
  text-offset-y: -4;
}
#poi [state="select"] {
  stroke-color: #e76f51;
  stroke-line-dash: 6, 3;
  stroke-line-dash-offset: 1;
}
`;

	it("compiles canonical flat-style CSS + Stage-1 pre-pass to the byte-identical program", () => {
		const legacy = compileMapsightVectorStyle(LEGACY_CSS);
		const canonical = compileMapsightVectorStyle(
			canonicalizeFlatStyleCss(FLAT_CSS),
		);
		expect(canonical).toBe(legacy);
	});

	it("resolves prefix collisions cleanly via the Stage-1 pre-pass", () => {
		const css =
			"#a { icon-anchor: 0.5 0.5; icon-anchor-origin: bottom-left; icon-anchor-x-units: fraction; }";
		const canonical = canonicalizeFlatStyleCss(css);
		expect(canonical).toContain("icon-anchorOrigin: bottom-left");
		expect(canonical).toContain("icon-anchorXUnits: fraction");
		expect(compileMapsightVectorStyle(canonical)).toBe(
			compileMapsightVectorStyle(
				"#a { icon-anchor: 0.5 0.5; icon-anchorOrigin: bottom-left; icon-anchorXUnits: fraction; }",
			),
		);
	});

	it("rewrites canonical text-value to text-text before compilation", () => {
		const css = "#a { text-value: Hello; }";
		expect(compileMapsightVectorStyle(css)).toContain(
			"_default_text.value = { value: 'Hello' }",
		);
		expect(compileMapsightVectorStyle(canonicalizeFlatStyleCss(css))).toBe(
			compileMapsightVectorStyle("#a { text-text: Hello; }"),
		);
	});

	it("canonicalizeFlatStyleCss leaves non-vector CSS declarations untouched", () => {
		const css =
			"#a {\n  z-index: 2;\n  text-offset-x: 4;\n}\n.b {\n  color: red;\n}\n";
		expect(canonicalizeFlatStyleCss(css)).toBe(
			"#a {\n  zIndex: 2;\n  text-offsetX: 4;\n}\n.b {\n  color: red;\n}\n",
		);
	});
});

describe("workspace vector-style SCSS corpus", () => {
	const repoRoot = resolve(import.meta.dirname, "../../..");
	const targets = [
		join(repoRoot, "packages/traffic-style/src/scss"),
		join(repoRoot, "starters/mapsight-host-starter/src/vector-styles"),
		join(repoRoot, "starters/mapsight-next-starter/src/vector-styles"),
		join(repoRoot, "starters/mapsight-vite-spa-starter/src/vector-styles"),
	].filter((dir) => existsSync(dir));

	it("round-trips and idempotently migrates every tracked workspace SCSS file", () => {
		const files = targets.flatMap((dir) => listScss(dir));
		expect(files.length).toBeGreaterThan(10);

		for (const file of files) {
			const source = readFileSync(file, "utf8");
			expect(roundTrip(source), file).toBe(source);
			for (const stage of ["compile", "runtime"] as const) {
				const once = migrateScss(source, {stage, file});
				expect(once.status, `${file} (${stage})`).not.toBe(
					"parse-error",
				);
				expect(
					once.output.split("\n").length,
					`${file} (${stage}) line count`,
				).toBe(source.split("\n").length);
				const twice = migrateScss(once.output, {stage, file});
				expect(twice.output, `${file} (${stage}) idempotent`).toBe(
					once.output,
				);
				expect(
					twice.changes,
					`${file} (${stage}) no second-pass changes`,
				).toEqual([]);
			}
		}
	});
});
