import fs from "node:fs/promises";
import path from "node:path";
import {parseArgs} from "node:util";

import {watch} from "chokidar";

import type {RawSourceMap} from "./diagnostics/types.ts";
import vectorStyleCompiler from "./index.ts";
import {compileScssFile} from "./sass.ts";

interface CliOptions {
	output: string;
	name: string;
	include: string[];
	watch: boolean;
	diagnostics: boolean;
}

const debounceAsync = (fn: () => Promise<void>, delay: number) => {
	let timer: NodeJS.Timeout;
	return () => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			fn().catch(console.error);
		}, delay);
	};
};

async function compile(input: string, opts: CliOptions) {
	let css: string;
	let sourceMap: RawSourceMap | undefined;
	if (input.endsWith(".scss") || input.endsWith(".sass")) {
		const result = compileScssFile(input, {
			loadPaths: [
				"node_modules",
				...opts.include.map((p: string) => path.resolve(p)),
			],
			sourceMap: opts.diagnostics,
		});
		css = result.css;
		sourceMap = result.sourceMap;
	} else {
		css = await fs.readFile(input, "utf8");
	}
	const outDir = path.resolve(opts.output);
	const cssPath = path.join(outDir, `${opts.name}.css`);
	const jsPath = path.join(outDir, `${opts.name}.js`);
	await fs.mkdir(outDir, {recursive: true});
	await fs.writeFile(cssPath, css);
	const js = vectorStyleCompiler(css, {
		onWarning: opts.diagnostics
			? (message) => console.warn(message)
			: (message) => console.warn(`Warning (${input}): ${message}`),
		...(opts.diagnostics && {
			diagnostics: true,
			sourceMap,
			sourceFile: path.relative(process.cwd(), input),
		}),
	});
	await fs.writeFile(jsPath, js);
	console.log(`Updated: ${cssPath}, ${jsPath}`);
}

const {values, positionals} = parseArgs({
	options: {
		output: {
			type: "string",
			short: "o",
			default: "tmp/mapsight-vector-styles",
		},
		name: {
			type: "string",
			short: "n",
			default: "default",
		},
		include: {
			type: "string",
			short: "i",
			default: "node_modules",
		},
		watch: {
			type: "boolean",
			default: false,
		},
		diagnostics: {
			type: "boolean",
			default: false,
		},
	},
	allowPositionals: true,
});

const input = positionals[0];

if (!input) {
	throw new Error("input SCSS or CSS file is required");
}

const options: CliOptions = {
	output: values.output,
	name: values.name,
	include: values.include.split(","),
	watch: values.watch,
	diagnostics: values.diagnostics,
};

await compile(input, options);

if (options.watch) {
	const debouncedCompile = debounceAsync(() => compile(input, options), 300);
	watch(input).on("change", debouncedCompile);
	console.log(`Watching ${input}...`);
}
