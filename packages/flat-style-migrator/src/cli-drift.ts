#!/usr/bin/env node
import {existsSync, mkdirSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";

import {buildDriftReport, driftMarkdown} from "./drift-checker.ts";

const USAGE = `mapsight-flat-style-drift — compare Mapsight vector-style vocabulary against installed OpenLayers flat-style keys

Usage:
  mapsight-flat-style-drift [options]

Options:
  --ol-root DIR           Path to installed OpenLayers package (default: resolved from "ol/package.json")
  --compare-ol-root DIR   Optional second OpenLayers package path to diff against
  --mapsight-root DIR     Path to Mapsight monorepo root (default: auto-detected from cwd or package root)
  --out DIR               Write drift-report.json and drift-report.md into DIR
  --fail-on-unknown       Exit 1 if OpenLayers documents flat keys not covered by the property table
  --json                  Print machine-readable JSON report to stdout
  --quiet                 Suppress human summary lines
  -h, --help              Show this help
`;

function resolveDefaultOlRoot(): string {
	const pkgUrl = import.meta.resolve("ol/package.json");
	return dirname(fileURLToPath(pkgUrl));
}

function findMapsightRoot(start: string): string | null {
	let current = resolve(start);
	for (let depth = 0; depth < 8; depth++) {
		const marker = join(
			current,
			"packages/vector-style-compiler/src/js/cssToRules/mapDeclaration.ts",
		);
		if (existsSync(marker)) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			break;
		}
		current = parent;
	}
	return null;
}

export async function runDriftCli(
	argv: string[] = process.argv.slice(2),
	io: {
		stdout?: (text: string) => void;
		stderr?: (text: string) => void;
	} = {},
): Promise<number> {
	const stdout = io.stdout ?? ((text: string) => process.stdout.write(text));
	const stderr = io.stderr ?? ((text: string) => process.stderr.write(text));

	let parsed: ReturnType<typeof parseArgs>;
	try {
		parsed = parseArgs({
			args: argv,
			allowPositionals: false,
			options: {
				"ol-root": {type: "string"},
				"compare-ol-root": {type: "string"},
				"mapsight-root": {type: "string"},
				out: {type: "string"},
				"fail-on-unknown": {type: "boolean"},
				json: {type: "boolean"},
				quiet: {type: "boolean"},
				help: {type: "boolean", short: "h"},
			},
		});
	} catch (error) {
		stderr(`${error instanceof Error ? error.message : String(error)}\n`);
		return 2;
	}

	const {values} = parsed;
	if (values.help) {
		stdout(USAGE);
		return 0;
	}

	let olRoot: string;
	try {
		olRoot = values["ol-root"]
			? resolve(values["ol-root"] as string)
			: resolveDefaultOlRoot();
	} catch (error) {
		stderr(
			`Could not resolve OpenLayers package. Pass --ol-root DIR. (${error instanceof Error ? error.message : String(error)})\n`,
		);
		return 2;
	}

	const mapsightRoot = values["mapsight-root"]
		? resolve(values["mapsight-root"] as string)
		: (findMapsightRoot(process.cwd()) ??
			findMapsightRoot(dirname(fileURLToPath(import.meta.url))));
	if (!mapsightRoot) {
		stderr(
			"Could not locate Mapsight repository root. Pass --mapsight-root DIR.\n",
		);
		return 2;
	}

	const report = await buildDriftReport({
		olRoot,
		compareOlRoot: values["compare-ol-root"]
			? resolve(values["compare-ol-root"] as string)
			: undefined,
		mapsightRoot,
	});

	if (values.out) {
		const outDir = resolve(values.out as string);
		mkdirSync(outDir, {recursive: true});
		writeFileSync(
			join(outDir, "drift-report.json"),
			`${JSON.stringify(report, null, "\t")}\n`,
		);
		writeFileSync(join(outDir, "drift-report.md"), driftMarkdown(report));
	}

	if (!values.quiet) {
		const s = report.summary;
		stdout(
			`ol@${report.ol.version}: ${s.flatKeys} flat keys — ` +
				`${s.worksAsIs} work as-is, ${s.worksWithStage1} work with Stage 1, ` +
				`${s.unknownToTable} unmodeled, ${s.prefixCollisions} prefix collisions, ` +
				`${s.metadataIssues} metadata ${s.metadataIssues === 1 ? "issue" : "issues"}\n`,
		);
	}

	if (values.json) {
		stdout(`${JSON.stringify(report)}\n`);
	}

	if (
		values["fail-on-unknown"] &&
		report.tableCoverage.unknownToTable.length > 0
	) {
		stderr(
			`drift check failed: ${report.tableCoverage.unknownToTable.length} OpenLayers flat keys are not modeled in the property table\n`,
		);
		return 1;
	}

	return 0;
}

const isDirectRun =
	process.argv[1] !== undefined &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
	runDriftCli()
		.then((code) => {
			process.exitCode = code;
		})
		.catch((error: unknown) => {
			process.stderr.write(
				`${error instanceof Error ? error.message : String(error)}\n`,
			);
			process.exitCode = 1;
		});
}
