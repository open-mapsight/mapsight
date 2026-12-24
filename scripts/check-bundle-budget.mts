/**
 * Size of the JavaScript and CSS that the pages of the built starters load
 * before anything is used. Code behind `import()` does not count. Needs a build
 * of the starters.
 */
import {appendFileSync, existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {gzipSync} from "node:zlib";

type Sizes = {js: number; css: number};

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
 * a script does not count. Only scripts have groups: attributes and code.
 */
const PAGE_PARTS =
	/<!--[\s\S]*?--!?>|<link\s[^>]*>|<script(\s[^>]*)?>([\s\S]*?)<\/script[^>]*>/gi;

function specifiers(code: string, pattern: RegExp): Array<string> {
	return Array.from(code.matchAll(pattern), (match) => match[1]!);
}

function attribute(tag: string, name: string): string | undefined {
	return new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(
		tag,
	)?.[1];
}

/** The files that a page loads at once, with everything they import statically. */
export function findInitialFiles(
	html: string,
	files: Target["files"],
): Array<string> {
	const found = new Set<string>();

	const add = (specifier: string, importer?: string) => {
		let file: string;
		if (specifier.startsWith(files.url)) {
			file = path.join(files.dir, specifier.slice(files.url.length));
		} else if (importer && /^\.{1,2}\//.test(specifier)) {
			file = path.join(path.dirname(importer), specifier);
		} else {
			// another host, a data URL
			return;
		}
		file = file.replace(/[?#].*$/, "");
		if (found.has(file)) {
			return;
		}
		if (!existsSync(file)) {
			throw new Error(
				`${specifier} is missing, imported by ${importer ?? "the page"}`,
			);
		}
		found.add(file);
		const pattern = file.endsWith(".css") ? CSS_IMPORT : STATIC_IMPORT;
		for (const next of specifiers(readFileSync(file, "utf8"), pattern)) {
			add(next, file);
		}
	};

	for (const [tag, attributes = "", code] of html.matchAll(PAGE_PARTS)) {
		if (code === undefined) {
			const href = attribute(tag, "href");
			if (
				/^<link/i.test(tag) &&
				href &&
				/^(?:stylesheet|modulepreload)$/.test(
					attribute(tag, "rel") ?? "",
				)
			) {
				add(href);
			}
			continue;
		}
		if (/\snomodule\b/i.test(attributes)) {
			continue;
		}
		const src = attribute(attributes, "src");
		if (src) {
			add(src);
		} else if (attribute(attributes, "type") === "module") {
			specifiers(code, STATIC_IMPORT).forEach((next) => add(next));
		}
	}

	return [...found];
}

/** Sum of the single files, in KiB, as a server sends them. */
export function measure(files: Array<string>): Sizes {
	const sum = (extension: string) =>
		files
			.filter((file) => file.endsWith(extension))
			.reduce(
				(size, file) =>
					size + gzipSync(readFileSync(file), {level: 9}).length,
				0,
			) / 1024;
	return {js: sum(".js"), css: sum(".css")};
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
			const size = sizes[type].toFixed(1);
			const ok = sizes[type] <= budget[type];
			rows.push(
				`| ${name} | ${label} | ${size} KiB | ${budget[type]} KiB | ${ok ? "✅" : "❌"} |`,
			);
			if (!ok) {
				failures.push(
					`${name}: ${size} KiB of ${label} at the start, the budget is ${budget[type]} KiB.`,
				);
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
