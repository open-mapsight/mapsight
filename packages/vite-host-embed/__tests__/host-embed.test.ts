import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {describe, expect, it} from "vitest";

import {
	type HostEmbedConfig,
	buildCacheControlBlock,
	buildHtaccess,
	buildSnippetsFromHtml,
	extractSnippetRegion,
	finalizeAppStylesheet,
	finalizeEntryModules,
	renderScriptSafeCmsHintsInHtml,
	renderSnippetDocument,
	renderSnippetsReadme,
	rewriteAbsoluteAssetPaths,
	rewriteCssUrlPaths,
	stripCmsHintsForDevHtml,
} from "../src";
import {stripHtmlCommentPlaceholdersFromScript} from "../src/extract-snippets.ts";

const baseConfig: HostEmbedConfig = {
	assetsBase: "/mapsight-assets",
	runtimeEntry: "embed",
	appStylesheet: "mapsight.css",
	embedTypeEntries: {
		simpleMap: "entries/simpleMap.ts",
	},
	snippetSources: [{name: "simple", file: "simple.html"}],
};

describe("rewriteCssUrlPaths", () => {
	it("rewrites unquoted absolute /img/ URLs to the deploy prefix", () => {
		const css = ".icon { background: url(/img/mapsight-icons/info.svg); }";
		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(
			".icon { background: url(/mapsight-assets/img/mapsight-icons/info.svg); }",
		);
	});

	it("rewrites double-quoted and single-quoted /img/ URLs", () => {
		const css = [
			'.a { background: url("/img/icons/a.svg"); }',
			".b { background: url('/img/icons/b.svg'); }",
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(
			[
				'.a { background: url("/mapsight-assets/img/icons/a.svg"); }',
				".b { background: url('/mapsight-assets/img/icons/b.svg'); }",
			].join("\n"),
		);
	});

	it("preserves whitespace, case, and query/hash suffixes inside url()", () => {
		const css = [
			'.a { background: url( "/img/sprite.svg?v=2#pin" ); }',
			".b { background: url( '/img/icon.png#top' ); }",
			".c { background: URL( /img/bg.webp?w=100 ); }",
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(
			[
				'.a { background: url( "/mapsight-assets/img/sprite.svg?v=2#pin" ); }',
				".b { background: url( '/mapsight-assets/img/icon.png#top' ); }",
				".c { background: URL( /mapsight-assets/img/bg.webp?w=100 ); }",
			].join("\n"),
		);
	});

	it("does not rewrite data, http(s), protocol-relative, relative, or already-prefixed URLs", () => {
		const css = [
			'.prefixed { background: url("/mapsight-assets/img/info.svg"); }',
			".prefixed-unquoted { background: url(/mapsight-assets/img/info.svg); }",
			'.data { background: url("data:image/svg+xml,<svg>/img/a.svg</svg>"); }',
			".https { background: url(https://cdn.example.com/img/a.svg); }",
			'.http { background: url("http://cdn.example.com/img/a.svg"); }',
			".proto { background: url(//cdn.example.com/img/a.svg); }",
			".rel1 { background: url(./img/a.svg); }",
			".rel2 { background: url(../img/a.svg); }",
			".other { background: url(/img-extra/a.svg); }",
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(css);
	});

	it("is idempotent and normalizes trailing slashes in assetBasePath", () => {
		const css = '.a { background: url("/img/a.svg"), url(/img/b.svg); }';
		const once = rewriteCssUrlPaths(css, "/mapsight-assets/");
		const twice = rewriteCssUrlPaths(once, "/mapsight-assets/");

		expect(once).toBe(
			'.a { background: url("/mapsight-assets/img/a.svg"), url(/mapsight-assets/img/b.svg); }',
		);
		expect(twice).toBe(once);
		expect(rewriteCssUrlPaths(css, "/")).toBe(css);
		expect(rewriteCssUrlPaths(css, "")).toBe(css);
	});

	it("ignores CSS comments, standalone strings, embedded url() in data URLs, mismatched quotes, and uppercase /IMG/", () => {
		const css = [
			'/* background: url(/img/comment.png); url("/img/comment2.png") */',
			'.str1 { content: "url(/img/a.png)"; }',
			".str2 { content: 'escaped \\' url(/img/a.png)'; }",
			".svg { background: url(\"data:image/svg+xml,<svg style='background:url(/img/a.png)'></svg>\"); }",
			".mismatch { background: url(\"/img/a.png'); }",
			'.upper { background: url("/IMG/logo.svg"); }',
			".ident { background: my-url(/img/a.png); }",
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(css);
	});

	it("recovers after an unclosed/mismatched quote at newline and rewrites subsequent valid url() tokens", () => {
		const css = [
			".bad { background: url(\"/img/a.png'); }",
			'.good { background: url("/img/b.png"); }',
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(
			[
				".bad { background: url(\"/img/a.png'); }",
				'.good { background: url("/mapsight-assets/img/b.png"); }',
			].join("\n"),
		);
	});

	it("handles escaped quotes in selectors, CRLF line continuations, comments inside quoted url(), and SVG data URLs with parens", () => {
		const css = [
			'.foo\\"bar{background:url(/img/icon.svg)}',
			".bar\\'baz{background:url('/img/icon2.svg')}",
			'.crlf { content: "line1\\\r\nurl(/img/ignored.svg)"; } .after-crlf { background: url(/img/real.svg); }',
			'.trailing-comment { background: url("/img/icon.svg"/*comment*/); }',
			'a{background:url(/*),url(/img/a.svg)}b{content:/**/"x"}',
			'.svg-comment { background: url("data:image/svg+xml,<svg>foo() url(/img/nope.svg)</svg>"/*comment*/); }',
			'.svg-modifier { background: url("data:image/svg+xml,<svg>foo() url(/img/nope.svg)</svg>" cross-origin); }',
			'.after-svg { background: url("/img/after.svg"); }',
		].join("\n");

		expect(rewriteCssUrlPaths(css, "/mapsight-assets")).toBe(
			[
				'.foo\\"bar{background:url(/mapsight-assets/img/icon.svg)}',
				".bar\\'baz{background:url('/mapsight-assets/img/icon2.svg')}",
				'.crlf { content: "line1\\\r\nurl(/img/ignored.svg)"; } .after-crlf { background: url(/mapsight-assets/img/real.svg); }',
				'.trailing-comment { background: url("/mapsight-assets/img/icon.svg"/*comment*/); }',
				'a{background:url(/*),url(/mapsight-assets/img/a.svg)}b{content:/**/"x"}',
				'.svg-comment { background: url("data:image/svg+xml,<svg>foo() url(/img/nope.svg)</svg>"/*comment*/); }',
				'.svg-modifier { background: url("data:image/svg+xml,<svg>foo() url(/img/nope.svg)</svg>" cross-origin); }',
				'.after-svg { background: url("/mapsight-assets/img/after.svg"); }',
			].join("\n"),
		);
	});

	it("does not double-prefix when assetBasePath itself starts with /img", () => {
		const css =
			'.a { background: url("/img/cdn/img/logo.svg"); } .b { background: url("/img/logo.svg"); }';

		const once = rewriteCssUrlPaths(css, "/img/cdn");
		expect(once).toBe(
			'.a { background: url("/img/cdn/img/logo.svg"); } .b { background: url("/img/cdn/img/logo.svg"); }',
		);
		expect(rewriteCssUrlPaths(once, "/img/cdn")).toBe(once);
	});
});

describe("rewriteAbsoluteAssetPaths", () => {
	it("recursively rewrites only CSS files in nested directories", async () => {
		const root = await fs.mkdtemp(
			path.join(os.tmpdir(), "mapsight-host-css-"),
		);

		try {
			await fs.mkdir(path.join(root, "nested"), {recursive: true});
			await fs.writeFile(
				path.join(root, "app.css"),
				'.a{background:url("/img/a.svg")}',
				"utf8",
			);
			await fs.writeFile(
				path.join(root, "nested", "theme.css"),
				".b{background:url('/img/b.svg')}",
				"utf8",
			);
			await fs.writeFile(
				path.join(root, "app.js"),
				'const u = "url(/img/c.svg)";',
				"utf8",
			);

			await rewriteAbsoluteAssetPaths(root, "/mapsight-assets");

			await expect(
				fs.readFile(path.join(root, "app.css"), "utf8"),
			).resolves.toBe('.a{background:url("/mapsight-assets/img/a.svg")}');
			await expect(
				fs.readFile(path.join(root, "nested", "theme.css"), "utf8"),
			).resolves.toBe(".b{background:url('/mapsight-assets/img/b.svg')}");
			await expect(
				fs.readFile(path.join(root, "app.js"), "utf8"),
			).resolves.toBe('const u = "url(/img/c.svg)";');
		} finally {
			await fs.rm(root, {recursive: true, force: true});
		}
	});
});

describe("buildHtaccess", () => {
	it("includes rewrite base and cache headers for stable entries", () => {
		const htaccess = buildHtaccess(baseConfig);

		expect(htaccess).toContain("RewriteBase /mapsight-assets/");
		expect(htaccess).not.toContain("RewriteRule ^snippets/");
		expect(htaccess).toContain('<FilesMatch "^(simpleMap|embed)\\.js$">');
		expect(htaccess).toContain('<FilesMatch "^mapsight\\.css$">');
	});

	it("emits a valid single-entry regex when embedTypeEntries is empty", () => {
		const htaccess = buildHtaccess({
			...baseConfig,
			embedTypeEntries: {},
		});

		expect(htaccess).toContain('<FilesMatch "^embed\\.js$">');
		expect(htaccess).not.toContain("(|");
		expect(htaccess).not.toContain("|)");
	});

	it("handles multiple entries, filters empty keys, and deduplicates runtimeEntry", () => {
		const block = buildCacheControlBlock({
			runtimeEntry: "embed",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {
				"": "entries/empty.ts",
				"   ": "entries/spaces.ts",
				simpleMap: "entries/simpleMap.ts",
				detailMap: "entries/detailMap.ts",
				embed: "entries/embed.ts",
			},
		});

		expect(block).toContain(
			'<FilesMatch "^(simpleMap|detailMap|embed)\\.js$">',
		);
	});

	it("escapes regex metacharacters in entry names and stylesheet filenames", () => {
		const block = buildCacheControlBlock({
			runtimeEntry: "embed.v2",
			appStylesheet: "mapsight.min+v1.css",
			embedTypeEntries: {
				"map.v1+test(a)[b]": "entries/map.ts",
			},
		});

		const jsPatternMatch = /<FilesMatch "(\^[^"]+\\\.js\$)">/.exec(block);
		const cssPatternMatch = /<FilesMatch "(\^[^"]+\\\.css\$)">/.exec(block);

		expect(jsPatternMatch?.[1]).toBe(
			"^(map\\.v1\\+test\\(a\\)\\[b\\]|embed\\.v2)\\.js$",
		);
		expect(cssPatternMatch?.[1]).toBe("^mapsight\\.min\\+v1\\.css$");

		const jsRegex = new RegExp(jsPatternMatch![1]!);
		expect(jsRegex.test("map.v1+test(a)[b].js")).toBe(true);
		expect(jsRegex.test("embed.v2.js")).toBe(true);
		expect(jsRegex.test("embedXv2.js")).toBe(false);
		expect(jsRegex.test(".js")).toBe(false);

		const cssRegex = new RegExp(cssPatternMatch![1]!);
		expect(cssRegex.test("mapsight.min+v1.css")).toBe(true);
		expect(cssRegex.test("mapsightXmin+v1.css")).toBe(false);
	});

	it("omits JS FilesMatch block when both embedTypeEntries and runtimeEntry are empty", () => {
		const block = buildCacheControlBlock({
			runtimeEntry: "",
			appStylesheet: "mapsight.css",
			embedTypeEntries: {},
		});

		expect(block).not.toContain('\\.js$">');
		expect(block).toContain('<FilesMatch "^mapsight\\.css$">');
	});

	it("normalizes trailing slash in assetsBase", () => {
		const htaccess = buildHtaccess({
			...baseConfig,
			assetsBase: "/mapsight-assets/",
		});

		expect(htaccess).toContain("RewriteBase /mapsight-assets/");
		expect(htaccess).not.toContain("/mapsight-assets//");
	});
});

describe("finalizeAppStylesheet", () => {
	it("keeps the hashed app stylesheet and writes a stable import wrapper", async () => {
		const assetsDir = await fs.mkdtemp(
			path.join(os.tmpdir(), "mapsight-host-embed-"),
		);

		try {
			await fs.writeFile(
				path.join(assetsDir, "mapsight-host-abc12345.css"),
				".app{color:red}",
				"utf8",
			);
			await fs.writeFile(
				path.join(assetsDir, "other-def67890.css"),
				".other{color:blue}",
				"utf8",
			);

			await finalizeAppStylesheet(assetsDir, {
				...baseConfig,
				appStylesheetPrefix: "mapsight-host",
			});

			await expect(
				fs.readFile(
					path.join(assetsDir, "mapsight-host-abc12345.css"),
					"utf8",
				),
			).resolves.toBe(".app{color:red}");
			await expect(
				fs.readFile(path.join(assetsDir, "mapsight.css"), "utf8"),
			).resolves.toBe('@import "./mapsight-host-abc12345.css";\n');
			await expect(
				fs.access(path.join(assetsDir, "other-def67890.css")),
			).rejects.toThrow();
		} finally {
			await fs.rm(assetsDir, {recursive: true, force: true});
		}
	});
});

describe("finalizeEntryModules", () => {
	it("keeps hashed entry modules and writes stable re-export wrappers", async () => {
		const assetsDir = await fs.mkdtemp(
			path.join(os.tmpdir(), "mapsight-host-embed-"),
		);

		try {
			await fs.writeFile(
				path.join(assetsDir, "embed.js"),
				"export default function browserEmbed() {}\n",
				"utf8",
			);
			await fs.writeFile(
				path.join(assetsDir, "simpleMap.js"),
				"export function simpleMap() {}\n",
				"utf8",
			);

			await finalizeEntryModules(assetsDir, baseConfig);

			const entries = await fs.readdir(assetsDir);
			const hashedEmbed = entries.find((name) =>
				/^embed-[a-zA-Z0-9_-]{8}\.js$/.test(name),
			);
			const hashedSimpleMap = entries.find((name) =>
				/^simpleMap-[a-zA-Z0-9_-]{8}\.js$/.test(name),
			);

			expect(hashedEmbed).toBeDefined();
			expect(hashedSimpleMap).toBeDefined();
			await expect(
				fs.readFile(path.join(assetsDir, hashedEmbed!), "utf8"),
			).resolves.toBe("export default function browserEmbed() {}\n");
			await expect(
				fs.readFile(path.join(assetsDir, hashedSimpleMap!), "utf8"),
			).resolves.toBe("export function simpleMap() {}\n");
			await expect(
				fs.readFile(path.join(assetsDir, "embed.js"), "utf8"),
			).resolves.toBe(
				`export * from "./${hashedEmbed}";\nexport {default} from "./${hashedEmbed}";\n`,
			);
			await expect(
				fs.readFile(path.join(assetsDir, "simpleMap.js"), "utf8"),
			).resolves.toBe(`export * from "./${hashedSimpleMap}";\n`);
		} finally {
			await fs.rm(assetsDir, {recursive: true, force: true});
		}
	});

	it("can write named-only wrappers for all entries", async () => {
		const assetsDir = await fs.mkdtemp(
			path.join(os.tmpdir(), "mapsight-host-embed-"),
		);

		try {
			await fs.writeFile(
				path.join(assetsDir, "embed.js"),
				"export function mountEmbed() {}\n",
				"utf8",
			);
			await fs.writeFile(
				path.join(assetsDir, "simpleMap.js"),
				"export function simpleMap() {}\n",
				"utf8",
			);

			await finalizeEntryModules(assetsDir, {
				...baseConfig,
				defaultEntryExports: [],
			});

			const entries = await fs.readdir(assetsDir);
			const hashedEmbed = entries.find((name) =>
				/^embed-[a-zA-Z0-9_-]{8}\.js$/.test(name),
			);

			expect(hashedEmbed).toBeDefined();
			await expect(
				fs.readFile(path.join(assetsDir, "embed.js"), "utf8"),
			).resolves.toBe(`export * from "./${hashedEmbed}";\n`);
		} finally {
			await fs.rm(assetsDir, {recursive: true, force: true});
		}
	});

	it("preserves default export when runtimeEntry or defaultEntryExports contain surrounding whitespace", async () => {
		const assetsDir = await fs.mkdtemp(
			path.join(os.tmpdir(), "mapsight-host-embed-"),
		);

		try {
			await fs.writeFile(
				path.join(assetsDir, "embed.js"),
				"export default function browserEmbed() {}\n",
				"utf8",
			);
			await fs.writeFile(
				path.join(assetsDir, "simpleMap.js"),
				"export function simpleMap() {}\n",
				"utf8",
			);

			await finalizeEntryModules(assetsDir, {
				...baseConfig,
				runtimeEntry: " embed ",
				embedTypeEntries: {
					" simpleMap ": "entries/simpleMap.ts",
				},
			});

			const entries = await fs.readdir(assetsDir);
			const hashedEmbed = entries.find((name) =>
				/^embed-[a-zA-Z0-9_-]{8}\.js$/.test(name),
			);

			expect(hashedEmbed).toBeDefined();
			await expect(
				fs.readFile(path.join(assetsDir, "embed.js"), "utf8"),
			).resolves.toBe(
				`export * from "./${hashedEmbed}";\nexport {default} from "./${hashedEmbed}";\n`,
			);
		} finally {
			await fs.rm(assetsDir, {recursive: true, force: true});
		}
	});
});

describe("renderSnippetsReadme", () => {
	it("points to dist/snippets and integration docs", () => {
		const readme = renderSnippetsReadme(baseConfig);

		expect(readme).toContain("dist/snippets");
		expect(readme).toContain("dist/mapsight-assets");
		expect(readme).toContain("CMS_PHP.md");
		expect(readme).toContain("CMS_EDITORS.md");
	});
});

describe("extractSnippetRegion", () => {
	it("extracts marked HTML and strips dev-only blocks", () => {
		const source = `<!-- mapsight:snippet:start -->
<div id="demo"></div>
<!-- mapsight:dev-only -->
<nav>dev</nav>
<!-- /mapsight:dev-only -->
<!-- mapsight:snippet:end -->`;

		expect(extractSnippetRegion(source, "index.html")).toBe(
			'<div id="demo"></div>',
		);
	});

	it("renders CMS hints inside scripts as JavaScript comments", () => {
		const source = `<!-- mapsight:snippet:start -->
<p><!-- mapsight:cms:replace text --></p>
<script type="module">
simpleMap({
	imagesUrl: "/mapsight-assets/img/", <!-- mapsight:cms:replace imagesUrl -->
});
</script>
<!-- mapsight:snippet:end -->`;

		expect(extractSnippetRegion(source, "index.html"))
			.toBe(`<p><!-- mapsight:cms:replace text --></p>
<script type="module">
simpleMap({
	imagesUrl: "/mapsight-assets/img/", // mapsight:cms:replace imagesUrl
});
</script>`);
	});
});

describe("renderScriptSafeCmsHintsInHtml", () => {
	it("only rewrites CMS hint comments inside script blocks", () => {
		const html = `<p><!-- mapsight:cms:replace text --></p>
<script>
value, <!-- mapsight:cms:replace value -->
</script>`;

		expect(renderScriptSafeCmsHintsInHtml(html))
			.toBe(`<p><!-- mapsight:cms:replace text --></p>
<script>
value, // mapsight:cms:replace value
</script>`);
	});
});

describe("stripHtmlCommentPlaceholdersFromScript", () => {
	it("removes Vite dep-scan HTML comment placeholders from inline script code", () => {
		const code = `simpleMap({
	imagesUrl: "/mapsight-assets/img/", <!---->
	featureSourceUrl: "/mapsight-assets/data/demo.geojson", <!---->
});`;

		expect(stripHtmlCommentPlaceholdersFromScript(code)).toBe(`simpleMap({
	imagesUrl: "/mapsight-assets/img/",
	featureSourceUrl: "/mapsight-assets/data/demo.geojson",
});`);
	});
});

describe("stripCmsHintsForDevHtml", () => {
	it("removes inline CMS hints from script blocks", () => {
		const html = `<script>
simpleMap({
	imagesUrl: "/mapsight-assets/img/", <!-- mapsight:cms:replace imagesUrl -->
});
</script>`;

		expect(stripCmsHintsForDevHtml(html)).toBe(`<script>
simpleMap({
	imagesUrl: "/mapsight-assets/img/",
});
</script>`);
	});
});

describe("renderSnippetDocument", () => {
	it("normalizes trailing slashes in assetsBase so deployment instructions never emit //", () => {
		const doc = renderSnippetDocument(
			{
				...baseConfig,
				assetsBase: "/mapsight-assets/",
			},
			"Demo snippet",
			'<div id="demo"></div>',
		);

		expect(doc).toContain("Deploy prefix example: /mapsight-assets/");
		expect(doc).not.toContain("/mapsight-assets//");
	});
});

describe("buildSnippetsFromHtml", () => {
	it("reads snippet markers from configured HTML files", () => {
		const appRoot = path.join(import.meta.dirname, "fixtures");
		const snippets = buildSnippetsFromHtml(appRoot, {
			...baseConfig,
			snippetSources: [{name: "simple", file: "simple.html"}],
		});

		expect(snippets.simple?.contents).toContain("mapsight-embed-demo");
		expect(snippets.simple?.contents).toContain(
			"/mapsight-assets/assets/embed.js",
		);
	});
});
