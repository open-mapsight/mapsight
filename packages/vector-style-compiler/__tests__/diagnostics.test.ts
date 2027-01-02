import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import type CircleStyle from "ol/style/Circle";

import {describe, expect, it} from "vitest";

import cssToRules from "../src/js/cssToRules.ts";
import compile, {
	type StyleDiagnostic,
	VectorStyleCompileError,
	analyzeMapsightVectorStyle,
} from "../src/js/index.ts";
import {importStyleModule, loadStyleModule} from "./helpers/loadStyleModule.ts";
import {
	compileScssFixture,
	rangeOf,
	readScssFixture,
} from "./helpers/scssFixture.ts";

function diagnosticsOf(css: string, options = {}) {
	const diagnostics: StyleDiagnostic[] = [];
	const warnings: string[] = [];
	compile(css, {
		diagnostics: true,
		...options,
		onDiagnostic: (d) => diagnostics.push(d),
		onWarning: (w) => warnings.push(w),
	});
	return {diagnostics, warnings};
}

describe("missing image-type diagnostic", () => {
	const scss = readScssFixture("debugger.scss").replace(
		"@include symbols.dot(7, $brand);",
		"circle-radius: 7;\n\tcircle-fill-color: $brand;",
	);

	it("reports the exact source range of the first ineffective declaration", () => {
		const css = `#point {\n\tzIndex: 3;\n\tcircle-radius: 7;\n\tcircle-fill-color: red;\n}\n`;
		const {diagnostics} = diagnosticsOf(css, {sourceFile: "point.css"});
		expect(diagnostics).toHaveLength(1);
		const [diagnostic] = diagnostics;
		expect(diagnostic).toMatchObject({
			code: "missing-image-type",
			severity: "warning",
			style: "point",
			group: "default",
			properties: ["circle-radius", "circle-fill-color"],
			source: rangeOf(css, "circle-radius: 7;", "point.css"),
			ruleIds: [0],
		});
		expect(diagnostic?.related.map((r) => r.source)).toEqual([
			rangeOf(css, "circle-radius: 7;", "point.css"),
			rangeOf(css, "circle-fill-color: red;", "point.css"),
			rangeOf(css, "#point", "point.css"),
		]);
	});

	it("keeps the legacy warning text and maps it to SCSS through Sass source maps", async () => {
		const {compileScssString} = await import("../src/js/sass.ts");
		const {scssFixtureDir} = await import("./helpers/scssFixture.ts");
		const {css, sourceMap} = compileScssString(
			scss,
			`${scssFixtureDir}/edited.scss`,
			{sourceMap: true, sourceRoot: scssFixtureDir},
		);
		const legacy: string[] = [];
		compile(css, {onWarning: (message) => legacy.push(message)});

		const {diagnostics, warnings} = diagnosticsOf(css, {sourceMap});
		expect(diagnostics.map((d) => d.message)).toEqual(legacy);
		const [diagnostic] = diagnostics;
		expect(diagnostic?.source).toEqual(
			rangeOf(scss, "circle-radius: 7;", "edited.scss"),
		);
		expect(diagnostic?.properties).toEqual([
			"circle-radius",
			"circle-fill-color",
		]);
		expect(warnings[0]).toMatch(
			/^edited\.scss:24:2: warning: Style "features" declares circle-radius, circle-fill-color but no image-type/,
		);
	});

	it("disappears once image-type is declared", () => {
		const {css, sourceMap} = compileScssFixture();
		expect(diagnosticsOf(css, {sourceMap}).diagnostics).toEqual([]);
	});
});

describe("source warning diagnostics", () => {
	it("keeps the texts of the plain warnings and adds their place", () => {
		const css = `#s {\n\tstroke-color: red;\n\tstroke-colour: blue;\n}\n#s:hover { stroke-width: 2; }\n@media print { #s { zIndex: 1; } }\n`;
		const plain: string[] = [];
		compile(css, {onWarning: (message) => plain.push(message)});

		const {diagnostics} = diagnosticsOf(css, {sourceFile: "s.css"});
		expect(diagnostics.map((d) => d.message)).toEqual(plain);
		expect(diagnostics.map((d) => [d.code, d.source])).toEqual([
			["source-warning", rangeOf(css, "stroke-colour: blue;", "s.css")],
			["source-warning", rangeOf(css, "#s:hover", "s.css")],
			["source-warning", rangeOf(css, "@media print", "s.css")],
		]);
	});
});

describe("compile errors in diagnostics mode", () => {
	it("carry the source range of the failing rule", () => {
		const css = `#ok { stroke-width: 1; }\n:not(#style) { stroke-color: red; }\n`;
		let error: unknown;
		try {
			compile(css, {diagnostics: true, sourceFile: "broken.css"});
		} catch (e) {
			error = e;
		}
		expect(error).toBeInstanceOf(VectorStyleCompileError);
		expect((error as VectorStyleCompileError).source).toEqual(
			rangeOf(css, ":not(#style)", "broken.css"),
		);
		expect((error as Error).message).toMatch(
			/^broken\.css:2:1: Cannot negate/,
		);
	});

	it("stay plain errors by default", () => {
		expect(() => compile(":not(#style) { stroke-color: red; }")).toThrow(
			/^Cannot negate/,
		);
	});
});

describe("zero overhead when disabled", () => {
	it("collects no provenance by default", () => {
		const {rules} = cssToRules("#a, .g #b { stroke-color: red; }");
		expect(rules).toHaveLength(2);
		for (const rule of rules) {
			expect(rule).not.toHaveProperty("provenance");
		}
	});

	it("does not read the diagnostics from additionalData", () => {
		const css = "#a { stroke-color: red; }";
		const additionalData = {diagnostics: "off"};
		expect(compile(css, {additionalData})).toBe(compile(css));
	});

	it("does not emit comments or diagnostics exports by default", () => {
		const output = compile("#a [x] { stroke-color: red; }");
		expect(output).not.toContain("mapsightStyleDiagnostics");
		expect(output).not.toContain("/* rule #");
	});
});

describe("generated diagnostics module", () => {
	it("exports the analysis and draws exactly like the production module", async () => {
		const {css, sourceMap} = compileScssFixture();
		const production = await loadStyleModule(compile(css));
		const program = compile(css, {diagnostics: true, sourceMap});
		const module = await importStyleModule(program);

		expect(module.mapsightStyleDiagnostics).toEqual(
			analyzeMapsightVectorStyle(css, {sourceMap}),
		);

		const env = {style: "features"};
		for (const state of [undefined, "highlight", "select"]) {
			const feature = new Feature({geometry: new Point([0, 0]), state});
			const a = production(env, feature)[0];
			const b = module.default(env, feature)[0];
			const imageA = a?.getImage() as CircleStyle;
			const imageB = b?.getImage() as CircleStyle;
			expect(imageB.getRadius()).toBe(imageA.getRadius());
			expect(imageB.getFill()?.getColor()).toBe(
				imageA.getFill()?.getColor(),
			);
			expect(b?.getStroke()?.getColor()).toBe(a?.getStroke()?.getColor());
			expect(b?.getZIndex()).toBe(a?.getZIndex());
		}
	});
});
