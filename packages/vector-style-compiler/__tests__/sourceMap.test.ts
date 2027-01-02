import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import {describe, expect, it, vi} from "vitest";

import {scanNodeEnd} from "../src/js/diagnostics/sourceLocator.ts";
import {
	createSourceMapLookup,
	decodeMappings,
} from "../src/js/diagnostics/sourceMap.ts";
import {analyzeMapsightVectorStyle} from "../src/js/index.ts";
import {compileScssFile, compileScssString} from "../src/js/sass.ts";
import {
	compileScssFixture,
	rangeOf,
	readScssFixture,
	scssFixtureDir,
} from "./helpers/scssFixture.ts";

const main = readScssFixture("debugger.scss");
const symbols = readScssFixture("_symbols.scss");

function analyzeFixture() {
	const {css, sourceMap} = compileScssFixture();
	return {css, provenance: analyzeMapsightVectorStyle(css, {sourceMap})};
}

function declaration(
	provenance: ReturnType<typeof analyzeFixture>["provenance"],
	selector: string,
	property: string,
) {
	const rule = provenance.rules.find((r) => r.selector === selector);
	const found = rule?.declarations.find((d) => d.property === property);
	if (!found) {
		throw new Error(`${selector} { ${property} } not found`);
	}
	return found;
}

describe("source map decoding", () => {
	it("decodes Base64 VLQ segments into absolute positions", () => {
		expect(decodeMappings("AAAA;AACA,EAAE;;ACDD")).toEqual([
			[[0, 0, 0, 0]],
			[
				[0, 0, 1, 0],
				[2, 0, 1, 2],
			],
			[],
			// relative to the previous segment: source +1, line -1, column -1
			[[0, 1, 0, 1]],
		]);
	});

	it("keeps unmapped segments and decodes multi-digit values", () => {
		// "gB" = 16, "D" = -1
		expect(decodeMappings("A,gBAAD")).toEqual([[[0], [16, 0, 0, -1]]]);
	});

	it("finds the closest mapping at or before a generated column", () => {
		const lookup = createSourceMapLookup({
			version: 3,
			sources: ["a.scss"],
			mappings: "AAAA,IAAI",
		});
		expect(lookup.originalPositionFor({line: 1, column: 1})).toMatchObject({
			source: "a.scss",
			line: 1,
			column: 1,
		});
		expect(lookup.originalPositionFor({line: 1, column: 7})).toMatchObject({
			line: 1,
			column: 5,
		});
		expect(lookup.originalPositionFor({line: 2, column: 1})).toBeNull();
	});

	it("finds no source in an unmapped region", () => {
		const lookup = createSourceMapLookup({
			version: 3,
			sources: ["a.scss"],
			mappings: "AAAA,I",
		});
		expect(lookup.originalPositionFor({line: 1, column: 4})).not.toBeNull();
		expect(lookup.originalPositionFor({line: 1, column: 5})).toBeNull();
	});

	it("rejects unsupported source map versions", () => {
		expect(() =>
			createSourceMapLookup({version: 2, sources: [], mappings: ""}),
		).toThrow(/version 2/);
	});
});

describe("Sass source map provenance", () => {
	it("maps declarations to the exact SCSS line and column range", () => {
		const {provenance} = analyzeFixture();
		expect(
			declaration(provenance, "#features", "stroke-color").source,
		).toEqual(rangeOf(main, "stroke-color: $brand;", "debugger.scss"));
		expect(
			declaration(provenance, "#features", "stroke-color").source,
		).toMatchObject({
			start: {line: 9, column: 2},
			end: {line: 9, column: 23},
		});
		expect(
			declaration(provenance, "#features [cluster]", "circle-radius")
				.source,
		).toEqual(rangeOf(main, "circle-radius: 14;", "debugger.scss"));
	});

	it("maps nested rules to their own nested selector", () => {
		const {provenance} = analyzeFixture();
		const rule = provenance.rules.find(
			(r) =>
				r.selector === "#features [geometry|type=Point] [state=select]",
		);
		expect(rule?.source).toEqual(
			rangeOf(main, '[state="select"]', "debugger.scss", 1),
		);
		expect(rule?.declarations[0]?.source).toEqual(
			rangeOf(main, "circle-fill-color: $select;", "debugger.scss"),
		);
	});

	it("maps mixin declarations into the partial that defines them", () => {
		const {provenance} = analyzeFixture();
		const imageType = declaration(
			provenance,
			"#features [geometry|type=Point]",
			"image-type",
		);
		expect(imageType.source).toEqual(
			rangeOf(symbols, "image-type: circle;", "_symbols.scss"),
		);
		expect(provenance.sources).toEqual(["debugger.scss", "_symbols.scss"]);
	});

	it("maps Sass nested properties to the nested declaration", () => {
		const {provenance} = analyzeFixture();
		const text = declaration(
			provenance,
			"#features [cluster] .clusterLabel",
			"text-text",
		);
		expect(text.source).toEqual(
			rangeOf(main, "text: attr(clusterSize);", "debugger.scss"),
		);
		expect(text.cssValue).toBe("attr(clusterSize)");
		expect(text.value).toBe("'' + props['clusterSize'] + ''");
	});

	it("covers a declaration that spans several lines", () => {
		const scss = "#s {\n\ttext-font:\n\t\tbold 12px\n\t\tsans-serif;\n}\n";
		const file = `${scssFixtureDir}/inline.scss`;
		const {css, sourceMap} = compileScssString(scss, file, {
			sourceMap: true,
			sourceRoot: scssFixtureDir,
		});
		const {rules} = analyzeMapsightVectorStyle(css, {sourceMap});
		expect(rules[0]?.declarations[0]?.source).toEqual(
			rangeOf(
				scss,
				"text-font:\n\t\tbold 12px\n\t\tsans-serif;",
				"inline.scss",
			),
		);
	});

	it("uses the parsed CSS declaration end across line breaks and escaped semicolons", () => {
		const value = "text-font: first,\nsecond\\;name;";
		const css = `#s { ${value} }`;
		expect(scanNodeEnd(css, 5, "decl", "scss")).toBe(5 + value.length);
		const provenance = analyzeMapsightVectorStyle(css);
		expect(declaration(provenance, "#s", "text-font").css).toEqual(
			rangeOf(css, value, "<css>"),
		);
	});

	it("does not end a declaration inside a comment", () => {
		const end = (...args: Parameters<typeof scanNodeEnd>) =>
			args[0].slice(args[1], scanNodeEnd(...args));
		const block = "a: b /* it's; } */ c; d: e;";
		expect(end(block, 0, "decl")).toBe("a: b /* it's; } */ c;");
		const line = "a: b // it's; }\n\tc; d: e;";
		expect(end(line, 0, "decl", "scss")).toBe("a: b // it's; }\n\tc;");
		// A double slash is no comment in CSS and in a URL.
		expect(end("a: b//c; d: e;", 0, "decl")).toBe("a: b//c;");
		const url = "a: url(http://example.com/b;c); d: e;";
		expect(end(url, 0, "decl", "scss")).toBe(
			"a: url(http://example.com/b;c);",
		);
		expect(end("a: b // c\nd: e", 0, "decl", "indented")).toBe("a: b // c");
	});

	it("keeps CSS ranges next to the SCSS ranges", () => {
		const {css, provenance} = analyzeFixture();
		const radius = declaration(
			provenance,
			"#features [cluster]",
			"circle-radius",
		);
		expect(radius.css).toEqual(rangeOf(css, "circle-radius: 14;", "<css>"));
	});

	it("uses CSS positions and sourceFile without a source map", () => {
		const css = "#a {\n\timage-type: circle;\n\tcircle-radius: 4;\n}\n";
		const provenance = analyzeMapsightVectorStyle(css, {
			sourceFile: "plain.css",
		});
		expect(provenance.rules[0]?.source).toEqual(
			rangeOf(css, "#a", "plain.css"),
		);
		expect(provenance.rules[0]?.declarations[1]?.source).toEqual(
			rangeOf(css, "circle-radius: 4;", "plain.css"),
		);
	});

	it("produces the same CSS with and without a source map", () => {
		const file = `${scssFixtureDir}/debugger.scss`;
		const plain = compileScssFile(file, {loadPaths: [scssFixtureDir]});
		const mapped = compileScssFile(file, {
			loadPaths: [scssFixtureDir],
			sourceMap: true,
		});
		expect(mapped.css).toBe(plain.css);
		expect(plain.sourceMap).toBeUndefined();
	});

	it("keeps relative SCSS string imports inside importRoot", () => {
		const load = (path: string) =>
			compileScssString(
				`@use "${path}";\n#s { stroke-width: 1; }\n`,
				`${scssFixtureDir}/inline.scss`,
				{importRoot: scssFixtureDir},
			);
		expect(load("symbols").css).toContain("stroke-width: 1");
		expect(() => load("../golden/basic")).toThrow(/Can't find stylesheet/);
		expect(() => load("../../helpers/scssFixture")).toThrow(
			/Can't find stylesheet/,
		);
		expect(() => load("/etc/hostname")).toThrow(/Can't find stylesheet/);
		expect(() => load("file:///etc/hostname")).toThrow(
			/Can't find stylesheet/,
		);
	});

	it("does not follow symbolic links out of importRoot", () => {
		const base = mkdtempSync(path.join(os.tmpdir(), "vsc-import-root-"));
		try {
			const root = path.join(base, "root");
			mkdirSync(root);
			writeFileSync(
				path.join(base, "_outside.scss"),
				"#o { zIndex: 1; }\n",
			);
			writeFileSync(
				path.join(root, "_inside.scss"),
				"#i { zIndex: 2; }\n",
			);
			symlinkSync(
				path.join(base, "_outside.scss"),
				path.join(root, "_link.scss"),
			);
			const load = (name: string) =>
				compileScssString(
					`@use "${name}";\n`,
					path.join(root, "entry.scss"),
					{
						importRoot: root,
					},
				);
			expect(load("inside").css).toContain("zIndex: 2");
			expect(() => load("link")).toThrow(/Can't find stylesheet/);
		} finally {
			rmSync(base, {recursive: true, force: true});
		}
	});

	it("resolves @use and @import inside importRoot like Sass", () => {
		const root = mkdtempSync(path.join(os.tmpdir(), "vsc-import-only-"));
		// Sass warns about every @import.
		const log = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		try {
			for (const file of [
				"_colors.scss",
				"_colors.import.scss",
				"plain.css",
				"plain/_index.scss",
				"theme/_index.scss",
				"theme/_index.import.scss",
				"_twice.scss",
				"twice.scss",
			]) {
				mkdirSync(path.join(root, path.dirname(file)), {
					recursive: true,
				});
				writeFileSync(
					path.join(root, file),
					`.from { text-text: "${file}"; }\n`,
				);
			}
			const load = (rule: string, importRoot?: string) => {
				try {
					const {css} = compileScssString(
						`${rule};\n`,
						path.join(root, "entry.scss"),
						{importRoot},
					);
					return /"(.+)"/.exec(css)?.[1];
				} catch (error) {
					return /It's not clear which file/.exec(String(error))?.[0];
				}
			};
			for (const [rule, file] of [
				['@use "colors"', "_colors.scss"],
				['@import "colors"', "_colors.import.scss"],
				['@import "colors.scss"', "_colors.import.scss"],
				['@use "theme"', "theme/_index.scss"],
				['@import "theme"', "theme/_index.import.scss"],
				['@use "plain"', "plain.css"],
				['@use "twice"', "It's not clear which file"],
			] as const) {
				expect(load(rule), rule).toBe(file);
				expect(load(rule, root), `${rule} with importRoot`).toBe(file);
			}
		} finally {
			log.mockRestore();
			rmSync(root, {recursive: true, force: true});
		}
	});

	it("maps sources of rooted SCSS strings to relative file names", () => {
		const result = compileScssString(
			'@use "symbols";\n#s {\n\t@include symbols.dot(3, red);\n}\n',
			`${scssFixtureDir}/inline.scss`,
			{
				sourceMap: true,
				sourceRoot: scssFixtureDir,
				importRoot: scssFixtureDir,
			},
		);
		expect(result.sourceMap?.sources).toEqual([
			"inline.scss",
			"_symbols.scss",
		]);
	});

	it("compiles SCSS strings with relative imports and relative source names", () => {
		const result = compileScssString(
			'@use "symbols";\n#s {\n\t@include symbols.dot(3, red);\n}\n',
			`${scssFixtureDir}/inline.scss`,
			{sourceMap: true, sourceRoot: scssFixtureDir},
		);
		expect(result.sourceMap?.sources).toEqual([
			"inline.scss",
			"_symbols.scss",
		]);
		const provenance = analyzeMapsightVectorStyle(result.css, {
			sourceMap: result.sourceMap,
		});
		expect(provenance.rules[0]?.source).toMatchObject({
			source: "inline.scss",
			start: {line: 2, column: 1},
		});
	});
});
