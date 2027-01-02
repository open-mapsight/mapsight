/** Corpus-level migration runs, `--write` safety and JSON/Markdown reports. */
import {
	existsSync,
	readFileSync,
	readdirSync,
	realpathSync,
	statSync,
	writeFileSync,
} from "node:fs";
import {join, relative, resolve, sep} from "node:path";

import {
	type Change,
	type FileStatus,
	type Flag,
	type Stage,
	migrateScss,
} from "./codemod.ts";
import {unifiedDiff} from "./diff.ts";

export type CorpusManifest = {
	source: string;
	branch: string;
	head: string;
	ref?: string;
	refHead?: string | null;
	files: Array<{path: string; origin: string; sha256: string}>;
};

export type CorpusInput = {
	name: string;
	root: string;
	files?: string[];
	manifest?: CorpusManifest;
};

export type FileReport = {
	path: string;
	origin: string;
	status: FileStatus;
	vectorStyle: boolean;
	declarations: number;
	changes: Change[];
	flags: Flag[];
	diff: string;
	error?: string;
};

export type CorpusReport = {
	name: string;
	root: string;
	source?: string;
	branch?: string;
	head?: string;
	ref?: string;
	refHead?: string | null;
	summary: {
		files: number;
		vectorStyleFiles: number;
		byStatus: Record<FileStatus, number>;
		changes: number;
		compileStageOnlyChanges: number;
		reviewFlags: number;
		infoFlags: number;
		flagsByCode: Record<string, number>;
		filesWithLegacyNames: number;
	};
	files: FileReport[];
};

export type MigrationReport = {
	tool: string;
	stage: Stage;
	corpora: CorpusReport[];
	renames: Array<{
		from: string;
		to: string;
		count: number;
		compileStageOnly: boolean;
	}>;
};

export function listScss(target: string): string[] {
	const stat = statSync(target);
	if (stat.isFile()) {
		return target.endsWith(".scss") ? [target] : [];
	}
	const out: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, {withFileTypes: true})) {
			if (entry.name === ".git" || entry.name === "node_modules") {
				continue;
			}
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				walk(path);
			} else if (entry.isFile() && entry.name.endsWith(".scss")) {
				out.push(path);
			}
		}
	};
	walk(target);
	return out.sort();
}

export function runCorpus(
	input: CorpusInput,
	stage: Stage,
): {report: CorpusReport; outputs: Map<string, string>} {
	const root = resolve(input.root);
	const files = input.files ?? listScss(root);
	const origins = new Map(
		input.manifest?.files.map((file) => [file.path, file.origin]) ?? [],
	);
	const outputs = new Map<string, string>();
	const reports: FileReport[] = files.map((absolute) => {
		const path = relative(root, absolute).split(sep).join("/");
		const source = readFileSync(absolute, "utf8");
		const result = migrateScss(source, {stage, file: path});
		if (result.output !== source) {
			outputs.set(absolute, result.output);
		}
		return {
			path,
			origin: origins.get(path) ?? "unknown",
			status: result.status,
			vectorStyle: result.vectorStyle,
			declarations: result.declarations,
			changes: result.changes,
			flags: result.flags,
			diff: unifiedDiff(source, result.output, `a/${path}`, `b/${path}`),
			...(result.error ? {error: result.error} : {}),
		};
	});
	const byStatus: Record<FileStatus, number> = {
		migrated: 0,
		"needs-review": 0,
		clean: 0,
		"not-vector-style": 0,
		"parse-error": 0,
	};
	const flagsByCode: Record<string, number> = {};
	for (const file of reports) {
		byStatus[file.status] += 1;
		for (const flag of file.flags) {
			const key = `${flag.severity}:${flag.code}`;
			flagsByCode[key] = (flagsByCode[key] ?? 0) + 1;
		}
	}
	const all = <T>(pick: (file: FileReport) => T[]) => reports.flatMap(pick);
	return {
		outputs,
		report: {
			name: input.name,
			root,
			source: input.manifest?.source,
			branch: input.manifest?.branch,
			head: input.manifest?.head,
			ref: input.manifest?.ref,
			refHead: input.manifest?.refHead,
			summary: {
				files: reports.length,
				vectorStyleFiles: reports.filter((file) => file.vectorStyle)
					.length,
				byStatus,
				changes: all((file) => file.changes).length,
				compileStageOnlyChanges: all((file) => file.changes).filter(
					(change) => change.compileStageOnly,
				).length,
				reviewFlags: all((file) => file.flags).filter(
					(flag) => flag.severity === "review",
				).length,
				infoFlags: all((file) => file.flags).filter(
					(flag) => flag.severity === "info",
				).length,
				flagsByCode,
				filesWithLegacyNames: reports.filter(
					(file) =>
						file.changes.length > 0 ||
						file.flags.some((flag) =>
							[
								"lossy-pair",
								"legacy-inert",
								"inert-alias",
								"requires-compile-stage",
							].includes(flag.code),
						),
				).length,
			},
			files: reports,
		},
	};
}

export function buildReport(
	inputs: CorpusInput[],
	stage: Stage,
): {report: MigrationReport; outputs: Array<Map<string, string>>} {
	const runs = inputs.map((input) => runCorpus(input, stage));
	const renames = new Map<
		string,
		{from: string; to: string; count: number; compileStageOnly: boolean}
	>();
	for (const {report} of runs) {
		for (const file of report.files) {
			for (const change of file.changes) {
				const key = `${change.from}\u0000${change.to}`;
				const entry = renames.get(key) ?? {
					from: change.from,
					to: change.to,
					count: 0,
					compileStageOnly: change.compileStageOnly,
				};
				entry.count += 1;
				renames.set(key, entry);
			}
		}
	}
	const report: MigrationReport = {
		tool: "@mapsight/flat-style-migrator",
		stage,
		corpora: runs.map((run) => run.report),
		renames: [...renames.values()].sort(
			(a, b) => b.count - a.count || a.from.localeCompare(b.from),
		),
	};
	return {report, outputs: runs.map((run) => run.outputs)};
}

/** Refuse to write outside `allowRoot` (resolved through symlinks). */
export function assertWritable(file: string, allowRoot: string): void {
	const root = realpathSync(resolve(allowRoot));
	const real = realpathSync(resolve(file));
	if (real !== root && !real.startsWith(`${root}${sep}`)) {
		throw new Error(
			`Refusing to write ${file}: outside --allow-write-root ${allowRoot}`,
		);
	}
}

/** Validates every target before the first write, so a refusal writes nothing. */
export function writeOutputs(
	outputs: Map<string, string>,
	allowRoot: string,
): number {
	for (const file of outputs.keys()) {
		assertWritable(file, allowRoot);
	}
	for (const [file, output] of outputs) {
		writeFileSync(file, output);
	}
	return outputs.size;
}

const STATUS_LABEL: Record<FileStatus, string> = {
	migrated: "safe auto-migrated",
	"needs-review": "flagged for review",
	clean: "clean (already canonical)",
	"not-vector-style": "not a vector style",
	"parse-error": "parse error",
};

export function reportMarkdown(report: MigrationReport): string {
	const lines: string[] = [];
	lines.push("# Flat-style SCSS migration plan", "");
	lines.push(
		`Stage: \`${report.stage}\` (${
			report.stage === "compile"
				? "canonical names are normalized before the compiler splits them; every rename is exact"
				: "runtime normalizer only; compile-stage-only renames are flagged"
		}).`,
		"",
	);
	lines.push(
		"Created by `mapsight-flat-style-migrate --report`. `--write` applies only the renames below; every flagged declaration stays as written.",
		"",
	);
	lines.push("## Summary", "");
	lines.push(
		"| Corpus | Files | Vector styles | Safe auto-migrated | Flagged for review | Clean | Not vector style | Renames | Review flags |",
	);
	lines.push(
		"| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
	);
	for (const corpus of report.corpora) {
		const s = corpus.summary;
		lines.push(
			`| ${corpus.name} | ${s.files} | ${s.vectorStyleFiles} | ${s.byStatus.migrated} | ${s.byStatus["needs-review"]} | ${s.byStatus.clean} | ${s.byStatus["not-vector-style"]} | ${s.changes} | ${s.reviewFlags} |`,
		);
	}
	lines.push("");
	for (const corpus of report.corpora) {
		if (corpus.source) {
			lines.push(
				`- **${corpus.name}**: snapshot of \`${corpus.source}\` (${corpus.branch}@${corpus.head}); ${corpus.summary.filesWithLegacyNames} files contain legacy names.`,
			);
		}
	}
	lines.push("", "## Renames applied by `--write`", "");
	lines.push(
		"| From | To | Count | Needs compile stage |",
		"| --- | --- | ---: | :---: |",
	);
	for (const rename of report.renames) {
		lines.push(
			`| \`${rename.from}\` | \`${rename.to}\` | ${rename.count} | ${rename.compileStageOnly ? "yes" : ""} |`,
		);
	}
	lines.push("", "## Review queue", "");
	for (const corpus of report.corpora) {
		const review = corpus.files.flatMap((file) =>
			file.flags
				.filter((flag) => flag.severity === "review")
				.map((flag) => ({file, flag})),
		);
		lines.push(`### ${corpus.name} (${review.length})`, "");
		if (review.length === 0) {
			lines.push("Nothing to review.", "");
			continue;
		}
		lines.push(
			"| Location | Flag | Property | Why | Suggestion |",
			"| --- | --- | --- | --- | --- |",
		);
		for (const {file, flag} of review) {
			const cell = (text: string) => text.replace(/\|/g, "\\|");
			lines.push(
				`| \`${file.path}:${flag.line}\` | ${flag.code} | \`${cell(flag.prop)}\` | ${cell(flag.message)} | ${flag.suggestion ? `\`${cell(flag.suggestion.split(";")[0]!)}\`` : ""} |`,
			);
		}
		lines.push("");
	}
	lines.push("## Files", "");
	for (const corpus of report.corpora) {
		lines.push(`### ${corpus.name}`, "");
		lines.push(
			"| File | Origin | Status | Renames | Review | Info |",
			"| --- | --- | --- | ---: | ---: | ---: |",
		);
		for (const file of corpus.files.filter(
			(f) => f.vectorStyle || f.status === "parse-error",
		)) {
			lines.push(
				`| \`${file.path}\` | ${file.origin} | ${STATUS_LABEL[file.status]} | ${file.changes.length} | ${file.flags.filter((f) => f.severity === "review").length} | ${file.flags.filter((f) => f.severity === "info").length} |`,
			);
		}
		const others = corpus.files.filter(
			(f) => !f.vectorStyle && f.status !== "parse-error",
		).length;
		lines.push(
			"",
			`${others} further files contain no vector-style declarations (DOM/UI CSS, variables, sprite maps) and are left untouched.`,
			"",
		);
	}
	return `${lines.join("\n")}\n`;
}

export function readManifest(
	path: string | undefined,
): Record<string, CorpusManifest> {
	if (!path || !existsSync(path)) {
		return {};
	}
	return JSON.parse(readFileSync(path, "utf8")) as Record<
		string,
		CorpusManifest
	>;
}
