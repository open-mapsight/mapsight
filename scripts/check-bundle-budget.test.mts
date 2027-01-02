import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {after, before, describe, it} from "node:test";
import {gzipSync} from "node:zlib";

import {
	findInitialFiles,
	findProblem,
	measure,
} from "./check-bundle-budget.mts";

const FILES = {
	"assets/entry.js": `import{a as e}from"./static.js";import"./effect.js";export*from"./again.js";const t=()=>import("./later.js");`,
	"assets/static.js": `import "./entry.js";\nexport const a = "import x from './text.js'";`,
	"assets/effect.js": "console.log(1)",
	"assets/again.js": "export {b} from '/assets/preloaded.js?v=1';",
	"assets/preloaded.js": "export const b = 2;",
	"assets/later.js": "export const later = 3;",
	"assets/old.js": "var old;",
	"assets/module.mjs": `import "./effect.js";`,
	"assets/page.css": `@import "./fonts.css";@import url(https://example.com/x.css);a{}`,
	"assets/fonts.css": `@import "icons.css";b{}`,
	"assets/icons.css": "i{}",
};

describe("findInitialFiles", () => {
	let dir: string;
	const find = (html: string) => {
		const {js, css} = findInitialFiles(html, {url: "/", dir});
		return [...js, ...css].map((file) => path.relative(dir, file)).sort();
	};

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
				"assets/icons.css",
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

	it("reads relative addresses, other spellings and `.mjs`", () => {
		assert.deepEqual(
			find(`<SCRIPT TYPE=Module SRC=./assets/module.mjs></SCRIPT>
				<link href='assets/fonts.css' rel='Stylesheet'>`),
			[
				"assets/effect.js",
				"assets/fonts.css",
				"assets/icons.css",
				"assets/module.mjs",
			],
		);
	});

	it("counts preloaded scripts and styles, but not fonts", () => {
		assert.deepEqual(
			find(`<link rel="preload" as="script" href="/assets/later.js">
				<link rel="preload" as="style" href="/assets/icons.css">
				<link rel="preload" as="font" href="/assets/text.woff2">`),
			["assets/icons.css", "assets/later.js"],
		);
	});

	it("takes the names of attributes from outside of their values", () => {
		assert.deepEqual(
			find(
				`<script data-note=" nomodule src=/x.js" src="/assets/effect.js"></script>`,
			),
			["assets/effect.js"],
		);
	});

	it("does not pass over a missing file", () => {
		assert.throws(
			() => find(`<script src="/assets/gone.js"></script>`),
			/gone\.js is missing/,
		);
		assert.throws(
			() =>
				findInitialFiles(`<script src="/other/app.js"></script>`, {
					url: "/assets/",
					dir,
				}),
			/\/other\/app\.js is missing/,
		);
	});

	it("adds up the gzip size by type", () => {
		const file = (name: keyof typeof FILES) => path.join(dir, name);
		const size = (name: keyof typeof FILES) =>
			gzipSync(FILES[name], {level: 9}).length / 1024;
		assert.deepEqual(
			measure({
				js: [file("assets/effect.js"), file("assets/module.mjs")],
				css: [file("assets/icons.css")],
			}),
			{
				js: size("assets/effect.js") + size("assets/module.mjs"),
				css: size("assets/icons.css"),
			},
		);
	});
});

describe("findProblem", () => {
	it("accepts a size within the budget", () => {
		assert.equal(findProblem(10, 10), undefined);
	});

	it("reports a size above the budget, and no size at all", () => {
		assert.match(
			findProblem(10.1, 10) ?? "",
			/10\.1 KiB .* budget is 10 KiB/,
		);
		assert.match(findProblem(0, 10) ?? "", /nothing found/);
	});
});
