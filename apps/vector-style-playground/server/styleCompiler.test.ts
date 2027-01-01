import assert from "node:assert/strict";
import path from "node:path";
import {after, describe, it} from "node:test";

import {createStyleCompiler} from "./styleCompiler.ts";

const ENDLESS = "@while true {}";

const options = {
	fixturesDir: path.join(import.meta.dirname, "../src/fixtures"),
	sourceName: "playground.scss",
};
/** Stops styles at the memory limit, but not at the time limit. */
const compiler = createStyleCompiler(options, {
	timeoutMs: 300_000,
	maxMemoryMb: 100,
});
const hastyCompiler = createStyleCompiler(options, {timeoutMs: 1500});
after(() => Promise.all([compiler.close(), hastyCompiler.close()]));

/** This option replaces the memory limit of the worker. */
const hasMemoryOption = [
	process.env.NODE_OPTIONS ?? "",
	...process.execArgv,
].some((option) => option.includes("max-old-space-size"));

const compile = (
	source: string,
	signal = new AbortController().signal,
	{compile: run} = compiler,
) => run(source, signal);

async function assertWorks(usedCompiler = compiler) {
	const result = await compile(
		"#a { stroke-width: 7; }",
		undefined,
		usedCompiler,
	);
	assert.ok(result.ok);
	assert.match(result.css, /stroke-width: 7/);
}

describe("createStyleCompiler", () => {
	it("returns each style to its own request", async () => {
		const widths = [1, 2, 3, 4, 5];
		const results = await Promise.all(
			widths.map((width) => compile(`#a { stroke-width: ${width}; }`)),
		);
		results.forEach((result, index) => {
			assert.ok(result.ok);
			assert.match(
				result.css,
				new RegExp(`stroke-width: ${widths[index]};`),
			);
		});
	});

	it("stops an endless loop after the time limit", async () => {
		const result = await compile(ENDLESS, undefined, hastyCompiler);
		assert.ok(!result.ok);
		assert.equal(result.stage, "limit");
		assert.match(result.error.message, /^Stopped after 1\.5 seconds/);
		await assertWorks(hastyCompiler);
	});

	it(
		"stops a style that needs too much memory",
		{
			skip: hasMemoryOption && "--max-old-space-size is set",
		},
		async () => {
			const result = await compile("@while true { a { b: c } }");
			assert.ok(!result.ok);
			assert.equal(result.stage, "limit");
			assert.match(result.error.message, /more than 100 MB of memory/);
			await assertWorks();
		},
	);

	it("stops as soon as nobody waits for the result", async () => {
		const abandoned = new AbortController();
		const running = compile(ENDLESS, abandoned.signal);
		const waiting = compile(ENDLESS, abandoned.signal);
		const next = assertWorks();
		setTimeout(() => abandoned.abort(), 100);
		await assert.rejects(running, {name: "AbortError"});
		await assert.rejects(waiting, {name: "AbortError"});
		await next;
	});
});
