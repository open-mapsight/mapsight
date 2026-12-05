import {readFileSync, readdirSync} from "node:fs";

import {describe, expect, it} from "vitest";

import compile from "../src/js/index.ts";

const fixturesUrl = new URL("./fixtures/golden/", import.meta.url);
const fixtures = readdirSync(fixturesUrl)
	.filter((name) => name.endsWith(".css"))
	.sort();

/**
 * The golden files were produced by the compiler before diagnostics existed.
 * Default (production) output must stay byte-identical to them.
 */
describe("production output golden files", () => {
	it("has fixtures", () => {
		expect(fixtures.length).toBeGreaterThan(0);
	});

	it.each(fixtures)(
		"%s compiles byte-identically by default",
		async (name) => {
			const css = readFileSync(new URL(name, fixturesUrl), "utf8");
			const golden = `./fixtures/golden/${name.replace(/\.css$/, "")}.golden.js.txt`;

			await expect(compile(css)).toMatchFileSnapshot(golden);
			await expect(compile(css, {})).toMatchFileSnapshot(golden);
		},
	);
});
