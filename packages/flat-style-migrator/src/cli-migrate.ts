#!/usr/bin/env node
import {mkdirSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";

import type {Stage} from "./codemod.ts";
import {
	type CorpusInput,
	buildReport,
	listScss,
	readManifest,
	reportMarkdown,
	writeOutputs,
} from "./migration-report.ts";

const USAGE = `mapsight-flat-style-migrate — opt-in OpenLayers flat-style SCSS migrator

Usage:
  mapsight-flat-style-migrate (--check | --write --allow-write-root DIR | --report) [options] [paths...]

Modes:
  --check                   Exit 1 when safe legacy renames remain (or review flags with --fail-on-review)
  --write                   Apply safe renames in place (requires --allow-write-root)
  --report                  Write migration-report.json and migration-report.md to --out

Options:
  --stage compile|runtime   Normalization stage (default: compile)
  --allow-write-root DIR    Safety root; refuses to write any file outside DIR
  --fail-on-review          With --check, exit 1 when declarations need manual review
  --out DIR                 Report output directory (default: reports)
  --corpus name=dir         Named corpus directory (repeatable)
  --manifest FILE           Optional JSON manifest with file origin metadata
  --json                    Print machine-readable JSON report to stdout
  --quiet                   Suppress human summary lines
  -h, --help                Show this help
`;

export function runMigrateCli(
	argv: string[] = process.argv.slice(2),
	io: {
		stdout?: (text: string) => void;
		stderr?: (text: string) => void;
	} = {},
): number {
	const stdout = io.stdout ?? ((text: string) => process.stdout.write(text));
	const stderr = io.stderr ?? ((text: string) => process.stderr.write(text));

	let parsed: ReturnType<typeof parseArgs>;
	try {
		parsed = parseArgs({
			args: argv,
			allowPositionals: true,
			options: {
				check: {type: "boolean"},
				write: {type: "boolean"},
				report: {type: "boolean"},
				stage: {type: "string", default: "compile"},
				"allow-write-root": {type: "string"},
				"fail-on-review": {type: "boolean"},
				out: {type: "string", default: "reports"},
				corpus: {type: "string", multiple: true},
				manifest: {type: "string"},
				json: {type: "boolean"},
				quiet: {type: "boolean"},
				help: {type: "boolean", short: "h"},
			},
		});
	} catch (error) {
		stderr(`${error instanceof Error ? error.message : String(error)}\n`);
		return 2;
	}

	const {values, positionals} = parsed;
	if (values.help) {
		stdout(USAGE);
		return 0;
	}

	const modes = [values.check, values.write, values.report].filter(
		Boolean,
	).length;
	if (modes === 0) {
		stdout(USAGE);
		return 2;
	}

	const stageValue = values.stage as string;
	if (stageValue !== "compile" && stageValue !== "runtime") {
		stderr(`unknown --stage ${stageValue}\n`);
		return 2;
	}
	const stage: Stage = stageValue;

	const manifest = readManifest(values.manifest as string | undefined);
	const corpusArgs = (values.corpus as string[] | undefined) ?? [];
	const inputs: CorpusInput[] = [];
	for (const spec of corpusArgs) {
		const eq = spec.indexOf("=");
		const name = eq > 0 ? spec.slice(0, eq) : "";
		const dir = eq > 0 ? spec.slice(eq + 1) : "";
		if (!name || !dir) {
			stderr(`--corpus expects name=dir, got ${spec}\n`);
			return 2;
		}
		inputs.push({name, root: dir, manifest: manifest[name]});
	}

	if (positionals.length > 0) {
		inputs.push({
			name: "paths",
			root: process.cwd(),
			files: positionals.flatMap((target) => listScss(resolve(target))),
		});
	}
	if (inputs.length === 0) {
		stdout(USAGE);
		return 2;
	}

	const {report, outputs} = buildReport(inputs, stage);
	const pending = report.corpora.reduce(
		(sum, corpus) => sum + corpus.summary.changes,
		0,
	);
	const review = report.corpora.reduce(
		(sum, corpus) => sum + corpus.summary.reviewFlags,
		0,
	);

	if (!values.quiet) {
		for (const corpus of report.corpora) {
			const s = corpus.summary;
			stdout(
				`${corpus.name}: ${s.files} files, ${s.vectorStyleFiles} vector styles — ` +
					`${s.byStatus.migrated} safe, ${s.byStatus["needs-review"]} flagged, ${s.byStatus.clean} clean, ` +
					`${s.byStatus["not-vector-style"]} other, ${s.byStatus["parse-error"]} parse errors; ` +
					`${s.changes} renames, ${s.reviewFlags} review flags\n`,
			);
		}
	}

	let exitCode = 0;
	if (values.report) {
		const out = resolve(values.out as string);
		mkdirSync(out, {recursive: true});
		writeFileSync(
			join(out, "migration-report.json"),
			`${JSON.stringify(report, null, "\t")}\n`,
		);
		writeFileSync(join(out, "migration-report.md"), reportMarkdown(report));
		if (!values.quiet) {
			stdout(
				`wrote ${join(out, "migration-report.json")} and migration-report.md\n`,
			);
		}
	}

	if (values.write) {
		const allowRoot = values["allow-write-root"] as string | undefined;
		if (!allowRoot) {
			stderr(
				"--write requires --allow-write-root DIR (every rewritten file must live below it)\n",
			);
			return 2;
		}
		let written = 0;
		try {
			for (const map of outputs) {
				written += writeOutputs(map, allowRoot);
			}
		} catch (error) {
			stderr(
				`${error instanceof Error ? error.message : String(error)}\n`,
			);
			return 2;
		}
		if (!values.quiet) {
			stdout(`rewrote ${written} files\n`);
		}
	}

	if (values.check) {
		if (pending > 0) {
			stderr(
				`check failed: ${pending} safe legacy declarations are not migrated (run --write)\n`,
			);
			exitCode = 1;
		}
		if (values["fail-on-review"] && review > 0) {
			stderr(`check failed: ${review} declarations need manual review\n`);
			exitCode = 1;
		}
	}

	if (values.json) {
		stdout(`${JSON.stringify(report)}\n`);
	}

	return exitCode;
}

const isDirectRun =
	process.argv[1] !== undefined &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
	process.exitCode = runMigrateCli();
}
