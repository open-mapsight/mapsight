/**
 * Size of the JavaScript and CSS that the pages of the built starters load
 * before anything is used. Needs a build of the starters.
 *
 * It reads the files and does not run them. Code behind `import()` does not
 * count, even if the page runs that import right at the start.
 */
import {appendFileSync, existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {gzipSync} from "node:zlib";

type Sizes = {js: number; css: number};
type Files = Record<keyof Sizes, Array<string>>;

type Target = {
	name: string;
	/** A built HTML page, relative to the repository. */
	page: string;
	/** Where the page finds its files: URL prefix and directory. */
	files: {url: string; dir: string};
	/**
	 * gzip, in KiB: the measured size plus about 5 %. Raise a budget only in the
	 * change that needs it, and say why there.
	 */
	budget: Sizes;
};

const ROOT = path.resolve(import.meta.dirname, "..");

const TARGETS: Array<Target> = [
	{
		name: "mapsight-host-starter",
		page: "starters/mapsight-host-starter/dist/snippets/simple.html",
		files: {url: "/", dir: "starters/mapsight-host-starter/dist"},
		budget: {js: 507, css: 28},
	},
	{
		name: "mapsight-vite-spa-starter",
		page: "starters/mapsight-vite-spa-starter/dist/index.html",
		files: {url: "/", dir: "starters/mapsight-vite-spa-starter/dist"},
		budget: {js: 447, css: 23},
	},
	{
		name: "mapsight-next-starter",
		page: "starters/mapsight-next-starter/.next/server/app/index.html",
		files: {
			url: "/_next/",
			dir: "starters/mapsight-next-starter/.next",
		},
		budget: {js: 539, css: 19},
	},
];

/** `import … from "x"`, `import "x"` and `export … from "x"`, not `import("x")`. */
const STATIC_IMPORT =
	/(?:^|[;}\n])\s*(?:import|export)\s*(?:[\w$*{}\s,]+?\bfrom\s*|(?<=import\s*))["']([^"']+)["']/g;

const CSS_IMPORT = /@import\s*(?:url\(\s*)?["']?([^"')\s;]+)/g;

/**
 * Comments, links and scripts, in one pass: a tag in a comment or in the text of
 * a script does not count. The groups are the attributes of a link, the
 * attributes of a script, and its code.
 */
const PAGE_PARTS =
	/<!--[\s\S]*?--!?>|<link(\s[^>]*)>|<script(\s[^>]*)?>([\s\S]*?)<\/script[^>]*>/gi;

const ATTRIBUTES =
	/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;

/** Stands for the address of the page, whatever its host is. */
const PAGE_URL = "https://page.invalid/";

function specifiers(code: string, pattern: RegExp): Array<string> {
	return Array.from(code.matchAll(pattern), (match) => match[1]!);
}

function parseAttributes(text = ""): Map<string, string> {
	return new Map(
		Array.from(
			text.matchAll(ATTRIBUTES),
			([, name, quoted, singleQuoted, bare]) => [
				name!.toLowerCase(),
				quoted ?? singleQuoted ?? bare ?? "",
			],
		),
	);
}

/** What a `<link>` loads for the first view. */
function linkType(link: Map<string, string>): keyof Files | undefined {
	const rel = (link.get("rel") ?? "").toLowerCase().split(/\s+/);
	const as = rel.includes("preload") && link.get("as")?.toLowerCase();
	if (rel.includes("stylesheet") || as === "style") {
		return "css";
	}
	return rel.includes("modulepreload") || as === "script" ? "js" : undefined;
}

/** The files that a page loads at once, with everything they import statically. */
export function findInitialFiles(html: string, files: Target["files"]): Files {
	const found = {js: new Set<string>(), css: new Set<string>()};

	const addImports = (code: string, base?: string) => {
		for (const next of specifiers(code, STATIC_IMPORT)) {
			// not a package name, which browsers do not load
			if (/^\.{0,2}\//.test(next)) {
				add("js", next, base);
			}
		}
	};
	const add = (type: keyof Files, address: string, base = PAGE_URL) => {
		const url = new URL(address, base);
		if (url.origin !== new URL(PAGE_URL).origin) {
			// another host, a data URL
			return;
		}
		const file = path.join(
			files.dir,
			decodeURIComponent(url.pathname.slice(files.url.length)),
		);
		if (!url.pathname.startsWith(files.url) || !existsSync(file)) {
			throw new Error(`${url.pathname} is missing in ${files.dir}`);
		}
		if (found[type].has(file)) {
			return;
		}
		found[type].add(file);

		const code = readFileSync(file, "utf8");
		if (type === "js") {
			addImports(code, url.href);
			return;
		}
		for (const next of specifiers(code, CSS_IMPORT)) {
			add("css", next, url.href);
		}
	};

	for (const [, linkText, scriptText, code] of html.matchAll(PAGE_PARTS)) {
		if (linkText !== undefined) {
			const link = parseAttributes(linkText);
			const type = linkType(link);
			const href = link.get("href");
			if (type && href) {
				add(type, href);
			}
		} else if (code !== undefined) {
			const script = parseAttributes(scriptText);
			const src = script.get("src");
			if (script.has("nomodule")) {
				continue;
			}
			if (src) {
				add("js", src);
			} else if (script.get("type")?.toLowerCase() === "module") {
				addImports(code);
			}
		}
	}

	return {js: [...found.js], css: [...found.css]};
}

/** Sum of the single files, in KiB, as a server sends them. */
export function measure(files: Files): Sizes {
	const sum = (paths: Array<string>) =>
		paths.reduce(
			(size, file) =>
				size + gzipSync(readFileSync(file), {level: 9}).length,
			0,
		) / 1024;
	return {js: sum(files.js), css: sum(files.css)};
}

export function findProblem(size: number, budget: number): string | undefined {
	if (size === 0) {
		return "nothing found. Every starter has some, so this script does not understand the page any more.";
	}
	return size > budget
		? `${size.toFixed(1)} KiB at the start, the budget is ${budget} KiB.`
		: undefined;
}

function main() {
	const rows: Array<string> = [];
	const failures: Array<string> = [];

	for (const {name, page, files, budget} of TARGETS) {
		const pagePath = path.join(ROOT, page);
		if (!existsSync(pagePath)) {
			failures.push(`${name} is not built: ${page} is missing.`);
			continue;
		}
		const sizes = measure(
			findInitialFiles(readFileSync(pagePath, "utf8"), {
				url: files.url,
				dir: path.join(ROOT, files.dir),
			}),
		);
		for (const [type, label] of [
			["js", "JavaScript"],
			["css", "CSS"],
		] as const) {
			const problem = findProblem(sizes[type], budget[type]);
			rows.push(
				`| ${name} | ${label} | ${sizes[type].toFixed(1)} KiB | ${budget[type]} KiB | ${problem ? "❌" : "✅"} |`,
			);
			if (problem) {
				failures.push(`${name}, ${label}: ${problem}`);
			}
		}
	}

	const table = [
		"### Size of the first load (gzip)",
		"",
		"| Starter | Type | Size | Budget | |",
		"| --- | --- | ---: | ---: | --- |",
		...rows,
		"",
	].join("\n");
	console.log(table);
	if (process.env.GITHUB_STEP_SUMMARY) {
		appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);
	}

	if (failures.length > 0) {
		console.error(failures.map((failure) => `- ${failure}`).join("\n"));
		console.error(
			"\nLoad code that the first view does not need with `import()`, or raise the budget in scripts/check-bundle-budget.mts and say why.",
		);
		process.exitCode = 1;
	}
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
	main();
}
