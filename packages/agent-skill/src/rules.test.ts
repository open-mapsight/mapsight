import {createHash} from "node:crypto";

import {describe, expect, it} from "vitest";

import {RULES} from "./rules/index.ts";
import type {Status} from "./rules/types.ts";
import {type Answer, serve} from "./test-fixtures/server.ts";
import {verify} from "./verify.ts";

const CONTAINER = '<div id="map"></div>';
const STYLES = '<link rel="stylesheet" href="/assets/mapsight.css">';
const BOOT = '<script type="module" src="/assets/boot.js"></script>';
const INLINE_CODE =
	'import {mountEmbed} from "/assets/embed.js"; mountEmbed("map", {});';
const INLINE = `<script type="module" nonce="abc">${INLINE_CODE}</script>`;
const EMBED = STYLES + CONTAINER + block() + BOOT;

function block(data: unknown = {}, attributes = " data-mapsight-embed") {
	const json = Array.isArray(data)
		? data
		: {containerId: "map", preset: "simpleMap", ...(data as object)};
	return `<script type="application/json"${attributes}>${JSON.stringify(json)}</script>`;
}

/** A page without problems of its own. */
function page(content: string, {head = "", html = ' lang="de"'} = {}) {
	return `<!doctype html><html${html}><head><title>Parkhäuser</title>${head}</head><body><main><h1>Parkhäuser</h1>${content}</main></body></html>`;
}

/** The map of OpenLayers after the start, with Mapsight's role and name. */
function openMap(
	content = "",
	attributes = ' role="region" aria-label="Parkhäuser auf der Karte"',
) {
	return `<div id="ol" tabindex="0"${attributes}><div class="ol-viewport"><canvas></canvas>${content}</div></div>`;
}

const sha256 = (text: string) =>
	`sha256-${createHash("sha256").update(text).digest("base64")}`;

interface Setup {
	csp?: string;
	/** Empty: the address is not known. */
	baseUrl?: string;
	/** Loads the page from a local server with these headers … */
	headers?: Answer["headers"];
	/** … and these files. */
	files?: Record<string, string | Answer>;
}

/** An empty list means that the rule says nothing. */
type Case = [about: string, statuses: Status[], html: string, setup?: Setup];

const CASES: Record<string, Case[]> = {
	"embed/markup": [
		["a data block", ["ok"], EMBED],
		["an inline script", ["ok"], STYLES + CONTAINER + INLINE],
		[
			"a container that nothing refers to",
			["warn"],
			`${EMBED}<div class="mapsight-embed" id="other"></div>`,
		],
		["boot.js without a data block", ["warn"], CONTAINER + BOOT],
		["only a container", ["warn"], '<div class="mapsight-embed"></div>'],
		["no map", ["incomplete"], page("")],
	],
	"embed/data-block": [
		["a complete block", ["ok"], EMBED],
		["no config", ["ok"], block({config: undefined})],
		["an empty config from PHP", ["ok"], block({config: []})],
		[
			"no marker after the start",
			["ok"],
			`<div id="map"><canvas></canvas></div>${block({}, "")}`,
		],
		["no marker before the start", ["fail"], CONTAINER + block({}, "")],
		[
			"another element",
			["fail"],
			'<div data-mapsight-embed>{"containerId":"map","preset":"simpleMap"}</div>',
		],
		[
			"another type",
			["fail"],
			'<script type="text/json" data-mapsight-embed>{}</script>',
		],
		["escaped JSON", ["fail"], block().replaceAll('"c', "&quot;c")],
		["typographic quotes", ["fail"], block().replace('{"', "{„")],
		["JSON that is cut off", ["fail"], block().replace("}</", "</")],
		["a list", ["fail"], block([1])],
		[
			"no containerId and no preset",
			["fail", "fail"],
			block({containerId: undefined, preset: ""}),
		],
		["text as config", ["fail"], block({config: "{}"})],
		["no data block", [], CONTAINER + INLINE],
	],
	"embed/container": [
		["one container", ["ok"], EMBED],
		[
			"two maps with a container each",
			["ok"],
			`${EMBED}<div id="b"></div>${block({containerId: "b"})}`,
		],
		[
			"a container for an inline script",
			["ok"],
			`${CONTAINER}<script type="module">browserEmbed(document.getElementById("map"), {});</script>`,
		],
		["no container", ["fail"], block()],
		["no container for an inline script", ["fail"], INLINE],
		["the same id twice", ["fail"], CONTAINER + CONTAINER + block()],
		["two maps for one container", ["fail"], CONTAINER + block() + block()],
		["nothing that starts a map", [], CONTAINER],
	],
	"embed/boot-script": [
		["a module", ["ok"], EMBED],
		[
			"a hash and a version in the address",
			["ok"],
			block() +
				'<script type="module" src="/assets/boot-Bq3xY9_a.js?v=2"></script>',
		],
		[
			'no type="module"',
			["fail"],
			`${block()}<script src="/assets/boot.js"></script>`,
		],
		["async", ["warn"], block() + BOOT.replace("src", "async src")],
		["a page without any script", ["fail"], page(CONTAINER + block())],
		[
			"another script that may do the same",
			["warn"],
			page(`${block()}<script src="/bootstrap.min.js"></script>`),
		],
		["a snippet without boot.js", ["warn"], CONTAINER + block()],
		[
			"boot.js of something else",
			[],
			page('<script src="/boot.js"></script>'),
		],
	],
	"embed/stylesheet": [
		["the stylesheet", ["ok"], EMBED],
		["no stylesheet", ["warn"], CONTAINER + block() + BOOT],
		["no map", [], page("")],
	],
	"embed/files": [
		[
			"files that are there",
			["ok"],
			EMBED,
			{
				files: {
					"/assets/boot.js": "",
					"/assets/mapsight.css": "",
				},
			},
		],
		[
			"a correct integrity attribute",
			["ok"],
			block() + BOOT.replace("src", `integrity="${sha256("1")}" src`),
			{files: {"/assets/boot.js": "1"}},
		],
		[
			"missing files of an inline script and a stylesheet",
			["fail", "fail"],
			STYLES + INLINE,
			{files: {}},
		],
		[
			"an error page with status 200 instead of the files",
			["fail", "fail"],
			EMBED,
			{
				files: {
					"/assets/boot.js": {headers: {"content-type": "text/html"}},
					"/assets/mapsight.css": {
						headers: {"content-type": "text/html"},
					},
				},
			},
		],
		[
			"a wrong integrity attribute",
			["fail"],
			block() + BOOT.replace("src", `integrity="${sha256("2")}" src`),
			{files: {"/assets/boot.js": "1"}},
		],
		[
			"a wrong hash next to a correct one that is weaker",
			["fail"],
			block() +
				BOOT.replace(
					"src",
					`integrity="${sha256("1")} sha512-YWJj" src`,
				),
			{files: {"/assets/boot.js": "1"}},
		],
		[
			"a server that does not answer",
			["incomplete"],
			`${block()}<script type="module" src="http://127.0.0.1:1/boot.js"></script>`,
			{files: {}},
		],
		["no files", [], page(""), {files: {}}],
	],
	"embed/caching": [
		[
			"files that browsers check every time",
			["ok"],
			EMBED,
			{
				files: {
					"/assets/boot.js": {
						headers: {"cache-control": "no-cache"},
					},
					"/assets/mapsight.css": "",
				},
			},
		],
		[
			"files that browsers keep",
			["warn", "warn"],
			EMBED,
			{
				files: {
					"/assets/boot.js": {
						headers: {"cache-control": "max-age=31536000"},
					},
					"/assets/mapsight.css": {
						headers: {"cache-control": "public, immutable"},
					},
				},
			},
		],
		[
			"a version in the address",
			[],
			`${block()}<script type="module" src="/assets/boot.js?v=2"></script>`,
			{
				files: {
					"/assets/boot.js": {
						headers: {"cache-control": "max-age=31536000"},
					},
				},
			},
		],
	],
	"csp/policy": [
		["a policy for scripts", ["ok"], page(""), {csp: "default-src 'self'"}],
		[
			"a policy in the head",
			["ok"],
			page("", {
				head: `<meta http-equiv="Content-Security-Policy" content="script-src 'self'">`,
			}),
		],
		[
			"a policy in the body, which browsers ignore",
			["incomplete"],
			page(
				`<meta http-equiv="Content-Security-Policy" content="script-src 'self'">`,
			),
		],
		[
			"a policy without rules for scripts",
			["warn"],
			page(""),
			{csp: "frame-ancestors 'self'"},
		],
		["no policy", ["warn"], page(""), {headers: {}}],
		[
			"a policy that only reports",
			["warn"],
			page(""),
			{
				headers: {
					"content-security-policy": "frame-ancestors 'self'",
					"content-security-policy-report-only": "script-src 'self'",
				},
			},
		],
		["HTML without headers", ["incomplete"], page("")],
	],
	"csp/script-unsafe-inline": [
		["only own files", ["ok"], "", {csp: "script-src 'self'"}],
		[
			"'unsafe-inline' next to a nonce",
			["ok"],
			"",
			{csp: "script-src 'unsafe-inline' 'nonce-abc'"},
		],
		[
			"'unsafe-inline' in one of two policies",
			["ok"],
			"",
			{csp: "script-src 'unsafe-inline', script-src 'self'"},
		],
		["'unsafe-inline'", ["fail"], "", {csp: "default-src 'unsafe-inline'"}],
		[
			"'unsafe-inline' for event handlers",
			["fail"],
			"",
			{csp: "script-src 'self'; script-src-attr 'unsafe-inline'"},
		],
		[
			"'unsafe-inline' in a policy that only reports",
			["warn"],
			page(""),
			{
				headers: {
					"content-security-policy-report-only":
						"script-src 'unsafe-inline'",
				},
			},
		],
		["no rule for scripts", [], "", {csp: "img-src 'self'"}],
	],
	"csp/script-sources": [
		[
			"named servers",
			["ok"],
			"",
			{csp: "script-src 'self' https://cdn.test/map/"},
		],
		[
			"https: next to 'strict-dynamic'",
			["ok"],
			"",
			{csp: "script-src https: 'nonce-abc' 'strict-dynamic'"},
		],
		["blob:", ["fail"], "", {csp: "script-src 'self' blob:"}],
		["data:", ["fail"], "", {csp: "script-src 'self' data:"}],
		["https:", ["fail"], "", {csp: "script-src https:"}],
		["a star", ["fail"], "", {csp: "default-src *"}],
		[
			"blob: for workers only",
			["ok"],
			"",
			{csp: "script-src 'self'; worker-src 'self' blob:"},
		],
		["no rule for scripts", [], "", {csp: "img-src 'self'"}],
	],
	"csp/script-unsafe-eval": [
		["no eval", ["ok"], "", {csp: "script-src 'self'"}],
		["eval", ["warn"], "", {csp: "script-src 'self' 'unsafe-eval'"}],
		["no rule for scripts", [], "", {csp: "img-src 'self'"}],
	],
	"csp/style-unsafe-inline": [
		["only own files", ["ok"], "", {csp: "style-src 'self'"}],
		["'unsafe-inline'", ["warn"], "", {csp: "style-src 'unsafe-inline'"}],
		["no rule for styles", [], "", {csp: "img-src 'self'"}],
	],
	"csp/image-blob": [
		["data: images", ["ok"], "", {csp: "img-src 'self' data:"}],
		["blob: images", ["warn"], "", {csp: "img-src 'self' blob:"}],
		["no rule for images", [], "", {csp: "script-src 'self'"}],
	],
	"csp/image-data": [
		["data: images", ["ok"], EMBED, {csp: "img-src 'self' data:"}],
		["no data: images", ["warn"], EMBED, {csp: "default-src 'self'"}],
		["a page without a map", [], page(""), {csp: "default-src 'self'"}],
	],
	"csp/inline-script": [
		["a nonce", ["ok"], INLINE, {csp: "script-src 'nonce-abc'"}],
		[
			"a hash",
			["ok"],
			INLINE,
			{csp: `script-src '${sha256(INLINE_CODE)}'`},
		],
		[
			"'unsafe-inline'",
			["ok"],
			INLINE,
			{csp: "script-src 'unsafe-inline'"},
		],
		["only own files", ["fail"], INLINE, {csp: "script-src 'self'"}],
		[
			"another nonce in the same response",
			["fail"],
			page(INLINE, {
				head: `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-other'">`,
			}),
		],
		[
			"a nonce in a policy from elsewhere",
			["incomplete"],
			INLINE,
			{csp: "script-src 'nonce-other'"},
		],
		["boot.js", [], EMBED, {csp: "script-src 'self'"}],
	],
	"csp/map-files": [
		["own files", ["ok"], EMBED, {csp: "default-src 'self'"}],
		[
			"the folder of the map",
			["ok"],
			EMBED,
			{csp: "default-src https://www.example.com/assets/"},
		],
		[
			"a nonce, which modules pass on",
			["ok"],
			CONTAINER + INLINE,
			{csp: "script-src 'nonce-abc'"},
		],
		[
			"another folder",
			// boot.js, the stylesheet and what boot.js loads
			["fail", "fail", "warn"],
			EMBED,
			{csp: "default-src https://www.example.com/js/"},
		],
		[
			"boot.js alone",
			["warn"],
			block() + BOOT,
			{csp: "script-src https://www.example.com/assets/boot.js"},
		],
		[
			"a hash for boot.js, but not for the files that it loads",
			["fail"],
			block() +
				BOOT.replace(
					"src",
					`integrity="${sha256('import "./chunk.js";')}" src`,
				),
			{
				csp: `script-src '${sha256('import "./chunk.js";')}'`,
				files: {"/assets/boot.js": 'import "./chunk.js";'},
			},
		],
		[
			"a nonce for a stylesheet, which does not pass it on",
			["fail"],
			`<link rel="stylesheet" href="/assets/mapsight.css" nonce="abc">${block()}`,
			{
				csp: "style-src 'nonce-abc'",
				files: {
					"/assets/mapsight.css":
						'@import "./mapsight-Bq3xY9_a.css";',
				},
			},
		],
		[
			"a preload without the nonce",
			["warn"],
			`<link rel="modulepreload" href="/assets/embed.js">${INLINE}`,
			{csp: "script-src 'nonce-abc'"},
		],
		[
			"own files, but the address of the page is not known",
			["incomplete", "incomplete"],
			`${block()}<script type="module" src="https://www.example.com/boot.js"></script>`,
			{csp: "script-src 'self'", baseUrl: ""},
		],
		[
			"http addresses that the browser upgrades",
			["ok"],
			block() + BOOT.replace("/a", "http://www.example.com/a"),
			{csp: "script-src 'self'; upgrade-insecure-requests"},
		],
		[
			"http addresses that the browser does not upgrade",
			["fail", "warn"],
			block() + BOOT.replace("/a", "http://www.example.com/a"),
			{csp: "script-src 'self'"},
		],
		["no policy", [], EMBED],
	],
	"csp/configured-servers": [
		[
			"tiles from an allowed server",
			["ok"],
			block({config: {tiles: "https://tiles.test/{z}/{x}/{y}.png"}}),
			{csp: "default-src 'self'; img-src https://tiles.test"},
		],
		[
			"data from an allowed server",
			["ok"],
			block({config: {layers: [{url: "//data.test/a.geojson"}]}}),
			{csp: "default-src 'self'; connect-src https://data.test"},
		],
		[
			"tiles from another server",
			["warn"],
			block({config: {tiles: "https://tiles.test/{z}/{x}/{y}.png"}}),
			{csp: "default-src 'self'"},
		],
		[
			"another server in an inline script",
			["warn"],
			`<script type="module">mountEmbed("map", {tiles: "https://tiles.test/{z}.png"})</script>`,
			{csp: "default-src 'self'"},
		],
		["only own files", [], EMBED, {csp: "default-src 'self'"}],
	],
	"csp/nonce": [
		[
			"the same nonce twice",
			["fail"],
			page(""),
			{headers: {"content-security-policy": "script-src 'nonce-abc'"}},
		],
		["no nonce", [], page(""), {headers: {}}],
	],
	"a11y/page-language": [
		["a language", [], page("")],
		["a snippet", [], EMBED],
		["no language", ["fail"], page("", {html: ""})],
		["an unknown language", ["fail"], page("", {html: ' lang="deutsch"'})],
	],
	"a11y/page-title": [
		["a title", [], page("")],
		["no title", ["fail"], "<!doctype html><p>"],
		["an empty title", ["fail"], "<!doctype html><title> </title>"],
		[
			"only the title of an icon",
			["fail"],
			"<!doctype html><svg><title>Logo</title></svg>",
		],
	],
	"a11y/zoom": [
		[
			"the usual viewport",
			[],
			'<meta name="viewport" content="width=device-width, initial-scale=1">',
		],
		[
			"a large limit",
			[],
			'<meta name="viewport" content="maximum-scale=5">',
		],
		[
			"no zoom",
			["fail"],
			'<meta name="viewport" content="width=device-width,user-scalable=no">',
		],
		[
			"a small limit",
			["fail"],
			'<meta name="viewport" content="maximum-scale=1.0">',
		],
	],
	"a11y/main-landmark": [
		["the map in the main content", [], page(openMap())],
		["no main landmark", ["warn"], `<!doctype html>${openMap()}`],
		[
			"the map elsewhere",
			["warn"],
			`<!doctype html><main></main>${openMap()}`,
		],
		["no map", [], "<!doctype html>"],
	],
	"a11y/heading": [
		["a heading before the map", [], page(openMap())],
		["no heading", ["warn"], `<!doctype html>${openMap()}`],
		[
			"a heading after the map",
			["warn"],
			`<!doctype html>${openMap()}<h1>Karte</h1>`,
		],
		["no map", [], "<!doctype html>"],
	],
	"a11y/map-hidden": [
		["a map for everyone", [], openMap()],
		[
			"a hidden map that the keyboard reaches",
			["fail"],
			`<div aria-hidden="true">${openMap()}</div>`,
		],
		[
			"a hidden map without keyboard access",
			["incomplete"],
			'<div aria-hidden="true"><div class="ol-viewport"></div></div>',
		],
	],
	"a11y/map-keyboard": [
		["a map with focus", [], openMap()],
		[
			"OpenLayers without tabindex",
			["warn"],
			'<div role="region"><div class="ol-viewport"><button>Suchen</button></div></div>',
		],
		[
			"OpenLayers with its canvas in the tab order",
			[],
			'<div><div class="ol-viewport"><canvas tabindex="0"></canvas></div></div>',
		],
		[
			"Leaflet with keyboard: false",
			["warn"],
			'<div class="leaflet-container leaflet-grab"></div>',
		],
		[
			"a map of Leaflet that does not move",
			[],
			'<div class="leaflet-container"></div>',
		],
		[
			"MapLibre",
			[],
			'<div class="maplibregl-map"><div class="maplibregl-canvas-container maplibregl-interactive"><canvas tabindex="0"></canvas></div></div>',
		],
		[
			"a hidden map",
			[],
			'<div aria-hidden="true"><div class="ol-viewport"></div></div>',
		],
		["a map before the start", [], EMBED],
	],
	"a11y/map-name": [
		["a region with a name", [], openMap()],
		["no role and no name", ["fail"], openMap("", "")],
		["no name", ["fail"], openMap("", ' role="region"')],
		[
			"the map of Leaflet",
			["fail"],
			'<div class="leaflet-container" tabindex="0"></div>',
		],
	],
	"a11y/control-name": [
		[
			"names from text, attributes and labels",
			[],
			openMap(
				'<button>Suchen</button><button aria-label="Vergrößern">+</button><a href="#"><img alt="Startseite"></a><label>Ort <input></label><label for="nr">Nummer</label><input id="nr">',
			),
		],
		[
			"controls without a name",
			["fail", "fail", "fail"],
			openMap(
				'<button></button><a href="#"><img alt=""></a><input type="text">',
			),
		],
		["a name that is only a sign", ["warn"], openMap("<button>+</button>")],
		[
			"markers with the same name",
			["warn", "warn"],
			openMap('<img role="button" alt="Marker">'.repeat(2)),
		],
		["a hidden control", [], openMap("<button hidden></button>")],
		["a control outside the map", [], `${openMap()}<button></button>`],
	],
	"a11y/control-language": [
		[
			"names in the language of the page",
			[],
			page(openMap('<button aria-label="Vergrößern">+</button>')),
		],
		[
			"English names on a German page",
			["warn", "warn"],
			page(
				openMap(
					'<button title="Zoom in">+</button><button aria-label="Zoom out">−</button>',
				),
			),
		],
		[
			"English names on an English page",
			[],
			page(openMap('<button title="Zoom in">+</button>'), {
				html: ' lang="en-GB"',
			}),
		],
		[
			"an English part of a German page",
			[],
			page(
				`<div lang="en">${openMap('<button title="Zoom in">+</button>')}</div>`,
			),
		],
	],
	"a11y/iframe-title": [
		["a title", [], '<iframe title="Karte"></iframe>'],
		["no title", ["fail"], "<iframe></iframe>"],
		["a hidden iframe", [], '<iframe style="display: none"></iframe>'],
	],
	"a11y/tab-order": [
		["the order of the page", [], '<p tabindex="0"><p tabindex="-1">'],
		["an order of its own", ["warn"], '<p tabindex="1">'],
	],
	"a11y/skip-link": [
		["no link", ["incomplete"], page(openMap())],
		[
			"a link past the map",
			[],
			page(
				`<a href="#list">Zur Liste</a>${openMap()}<ul id="list"></ul>`,
			),
		],
		[
			"a link that leads before the map",
			["incomplete"],
			page(`<a href="#top">Nach oben</a><p id="top">${openMap()}`),
		],
		[
			"the skip links of Mapsight",
			[],
			page(
				CONTAINER +
					block({
						config: {createOptions: {uiState: {skipLinks: true}}},
					}),
			),
		],
	],
	"a11y/text-alternative": [
		["a map", ["incomplete"], openMap()],
		["no map", [], page("")],
	],
	"a11y/rendered-map": [
		["a map before the start", ["incomplete"], EMBED],
		["a map after the start", [], openMap()],
		["no map", [], page("")],
	],
};

async function statusesOf(
	rule: string,
	html: string,
	{csp, baseUrl = "https://www.example.com/", headers, files}: Setup,
): Promise<Status[]> {
	const options = {csp: csp === undefined ? undefined : [csp]};
	const {findings} =
		headers || files
			? await verify(
					{
						url: await serve({
							"/": {body: html, ...(headers && {headers})},
							...files,
						}),
						...options,
					},
					{allowPrivate: true},
				)
			: await verify({html, baseUrl, ...options}, {files: false});
	return findings
		.filter((finding) => finding.rule === rule)
		.map(({status}) => status);
}

describe.each(Object.entries(CASES))("%s", (rule, cases) => {
	it.each(cases)("%s: %j", async (_, statuses, html, setup = {}) => {
		expect(await statusesOf(rule, html, setup)).toEqual(statuses);
	});
});

it("has cases with and without problems for every rule", () => {
	// A new nonce for every response needs a server of its own, see verify.test.ts.
	const withoutSuccess = ["csp/nonce"];
	expect(Object.keys(CASES)).toEqual(RULES.map(({id}) => id));
	for (const [rule, cases] of Object.entries(CASES)) {
		const statuses = cases.map(([, found]) => found);
		const success = rule.startsWith("a11y/")
			? statuses.some((found) => found.length === 0)
			: statuses.some((found) => found.join() === "ok");
		expect([rule, success]).toEqual([rule, !withoutSuccess.includes(rule)]);
		expect([
			rule,
			statuses.flat().some((status) => status !== "ok"),
		]).toEqual([rule, true]);
	}
});
