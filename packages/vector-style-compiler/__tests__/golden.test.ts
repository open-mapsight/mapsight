import {readFileSync, readdirSync} from "node:fs";

import {describe, expect, it} from "vitest";

import compile from "../src/js/index.ts";

const fixturesUrl = new URL("./fixtures/golden/", import.meta.url);
const fixtures = readdirSync(fixturesUrl)
	.filter((name) => name.endsWith(".css"))
	.sort();

const readFixture = (name: string) =>
	readFileSync(new URL(name, fixturesUrl), "utf8");

const DIAGNOSTICS_EXPORT_MARKER =
	"\n/** Compiler provenance for style debugging (compiled with diagnostics). */\n";

/**
 * The golden files were produced by the compiler before diagnostics existed.
 * Default (production) output must stay byte-identical to them.
 */
describe("production output golden files", () => {
	it("has fixtures", () => {
		expect(fixtures.length).toBeGreaterThan(0);
	});

	it.each(fixtures)(
		"%s compiles byte-identically by default and with diagnostics: false",
		async (name) => {
			const css = readFixture(name);
			const golden = `./fixtures/golden/${name.replace(/\.css$/, "")}.golden.js.txt`;

			await expect(compile(css)).toMatchFileSnapshot(golden);
			await expect(compile(css, {})).toMatchFileSnapshot(golden);
			await expect(
				compile(css, {diagnostics: false}),
			).toMatchFileSnapshot(golden);
			await expect(
				compile(css, {
					diagnostics: false,
					sourceFile: "ignored.css",
					onDiagnostic: () => {
						throw new Error("not called without diagnostics");
					},
				}),
			).toMatchFileSnapshot(golden);
		},
	);
});

describe("diagnostics output", () => {
	it.each(fixtures)(
		"%s only adds comment lines and the diagnostics export",
		(name) => {
			const css = readFixture(name);
			const production = compile(css);
			const diagnostics = compile(css, {
				diagnostics: true,
				// A comment can contain any text, also calls of helpers.
				sourceFile:
					"get(replace(mapsightRuntimeIcon(switch (state) {.css",
			});

			const markerIndex = diagnostics.indexOf(DIAGNOSTICS_EXPORT_MARKER);
			expect(markerIndex).toBeGreaterThan(0);
			expect(diagnostics.slice(markerIndex)).toContain(
				"export const mapsightStyleDiagnostics = {",
			);

			const body = diagnostics.slice(0, markerIndex).split("\n");
			const inserted = body.filter(
				(line) => !production.split("\n").includes(line),
			);
			expect(
				inserted.every((line) => /^\s*\/\* .* \*\/$/.test(line)),
			).toBe(true);

			const withoutComments = body
				.filter(
					(line) =>
						!/^\s*\/\* (rule|merged|[\w-]+: ).* \*\/$/.test(line),
				)
				.join("\n");
			expect(withoutComments).toBe(production);
		},
	);
});
