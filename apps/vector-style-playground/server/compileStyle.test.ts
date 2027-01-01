import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {after, describe, it} from "node:test";

import compileStyle from "./compileStyle.ts";

const fixturesDir = mkdtempSync(path.join(tmpdir(), "style-playground-"));
mkdirSync(path.join(fixturesDir, "theme"));
writeFileSync(path.join(fixturesDir, "theme/_broken.scss"), "$a: 1;\n$b: ;\n");
after(() => rmSync(fixturesDir, {recursive: true}));

const compile = (source: string, maxOutputLength?: number) =>
	compileStyle(source, {
		fixturesDir,
		sourceName: "style.scss",
		maxOutputLength,
	});

/** Compiles a broken style and returns what the editor shows. */
function failure(source: string, maxOutputLength?: number) {
	const result = compile(source, maxOutputLength);
	assert.ok(!result.ok);
	const {message, source: range} = result.error;
	return {stage: result.stage, message, file: range?.source, ...range?.start};
}

describe("compileStyle", () => {
	it("returns the code with and without diagnostics", () => {
		const result = compile("#a { stroke-color: red; }");
		assert.ok(result.ok);
		assert.match(result.production, /export default/);
		assert.doesNotMatch(result.production, /mapsightStyleDiagnostics/);
		assert.match(
			result.diagnostics,
			/export const mapsightStyleDiagnostics/,
		);
	});

	it("locates Sass errors in the style and in files it loads", () => {
		const inStyle = failure("#a {\n\tstroke-color: $missing;\n}");
		assert.match(inStyle.message, /^Sass: Undefined variable/);
		assert.deepEqual(
			[inStyle.stage, inStyle.file, inStyle.line, inStyle.column],
			["sass", "style.scss", 2, 16],
		);

		const inPartial = failure('@use "theme/broken";');
		assert.deepEqual(
			[inPartial.stage, inPartial.file, inPartial.line],
			["sass", "theme/_broken.scss", 2],
		);
	});

	it("locates errors of the style compiler", () => {
		const {stage, message, file, line} = failure(
			"#a { stroke-width: 1; }\n#a :not(#b) { stroke-width: 2; }",
		);
		assert.match(message, /^Compiler: /);
		assert.deepEqual([stage, file, line], ["compile", "style.scss", 2]);
	});

	it("limits the size of the generated code", () => {
		const style = "#a { stroke-color: red; }";
		const result = compile(style);
		assert.ok(result.ok);
		const length = result.production.length + result.diagnostics.length;
		assert.ok(compile(style, length).ok);
		assert.equal(failure(style, length - 1).stage, "limit");
		assert.equal(failure(style, 10).stage, "limit");
	});
});
