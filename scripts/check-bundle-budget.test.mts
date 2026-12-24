import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {after, before, describe, it} from "node:test";
import {gzipSync} from "node:zlib";

import {findInitialFiles, measure} from "./check-bundle-budget.mts";

const FILES = {
	"assets/entry.js": `import{a as e}from"./static.js";import"./effect.js";export*from"./again.js";const t=()=>import("./later.js");`,
	"assets/static.js": `import "./entry.js";\nexport const a = "import x from './text.js'";`,
	"assets/effect.js": "console.log(1)",
	"assets/again.js": "export {b} from '/assets/preloaded.js?v=1';",
	"assets/preloaded.js": "export const b = 2;",
	"assets/later.js": "export const later = 3;",
	"assets/old.js": "var old;",
	"assets/page.css": `@import "./fonts.css";@import url(https://example.com/x.css);a{}`,
	"assets/fonts.css": "b{}",
};

describe("findInitialFiles", () => {
	let dir: string;
	const find = (html: string) =>
		findInitialFiles(html, {url: "/", dir})
			.map((file) => path.relative(dir, file))
			.sort();

	before(() => {
		dir = mkdtempSync(path.join(tmpdir(), "bundle-budget-"));
		mkdirSync(path.join(dir, "assets"));
		for (const [name, code] of Object.entries(FILES)) {
			writeFileSync(path.join(dir, name), code);
		}
	});
	after(() => rmSync(dir, {recursive: true}));

	it("follows static imports, but not `import()`", () => {
		assert.deepEqual(
			find(`<script type="module" crossorigin src="/assets/entry.js"></script>
				<script nomodule src="/assets/old.js"></script>`),
			[
				"assets/again.js",
				"assets/effect.js",
				"assets/entry.js",
				"assets/preloaded.js",
				"assets/static.js",
			],
		);
	});

	it("reads inline modules, preloaded modules and imported styles", () => {
		assert.deepEqual(
			find(`<!-- <script src="/assets/entry.js"></script> -->
				<link rel="stylesheet" href="/assets/page.css">
				<link rel="modulepreload" href="/assets/preloaded.js">
				<link rel="prefetch" href="/assets/later.js">
				<script type="module">import "/assets/effect.js";</script>
				<script src="https://example.com/other.js"></script>`),
			[
				"assets/effect.js",
				"assets/fonts.css",
				"assets/page.css",
				"assets/preloaded.js",
			],
		);
	});

	it("passes over tags in the text of a script", () => {
		assert.deepEqual(
			find(`<script>const a = '<link rel="stylesheet" href="/assets/page.css"><!--';</script >
				<SCRIPT src="/assets/effect.js"></SCRIPT>`),
			["assets/effect.js"],
		);
	});

	it("does not pass over a missing file", () => {
		assert.throws(
			() => find(`<script src="/assets/gone.js"></script>`),
			/gone\.js is missing/,
		);
	});

	it("adds up the gzip size by type", () => {
		const files = ["effect.js", "later.js", "fonts.css"].map((name) =>
			path.join(dir, "assets", name),
		);
		const size = (name: keyof typeof FILES) =>
			gzipSync(FILES[name], {level: 9}).length / 1024;
		assert.deepEqual(measure(files), {
			js: size("assets/effect.js") + size("assets/later.js"),
			css: size("assets/fonts.css"),
		});
	});
});
