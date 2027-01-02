import {execFileSync} from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

import {afterEach, describe, expect, it} from "vitest";

import {runDriftCli} from "./cli-drift.ts";
import {runMigrateCli} from "./cli-migrate.ts";
import {type DriftReport} from "./drift-checker.ts";
import {type MigrationReport} from "./migration-report.ts";

const LEGACY =
	"#a {\n\tzIndex: 2;\n\ttext: {\n\t\ttext: attr(name);\n\t\toffsetX: 4;\n\t}\n}\n";
const LOSSY = "#b {\n\ticon-sizeX: 24;\n\ticon-sizeY: 24;\n}\n";

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), `flat-style-${prefix}-`));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop()!;
		rmSync(dir, {recursive: true, force: true});
	}
});

function captureMigrate(...argv: string[]) {
	let stdout = "";
	let stderr = "";
	const code = runMigrateCli(argv, {
		stdout: (text) => {
			stdout += text;
		},
		stderr: (text) => {
			stderr += text;
		},
	});
	return {code, stdout, stderr};
}

async function captureDrift(...argv: string[]) {
	let stdout = "";
	let stderr = "";
	const code = await runDriftCli(argv, {
		stdout: (text) => {
			stdout += text;
		},
		stderr: (text) => {
			stderr += text;
		},
	});
	return {code, stdout, stderr};
}

function fixtureDir(): string {
	const dir = makeTempDir("cli");
	mkdirSync(join(dir, "styles"));
	writeFileSync(join(dir, "styles/legacy.scss"), LEGACY);
	writeFileSync(join(dir, "styles/lossy.scss"), LOSSY);
	writeFileSync(join(dir, "styles/ui.scss"), ".button { color: red; }\n");
	return dir;
}

describe("mapsight-flat-style-migrate CLI", () => {
	it("requires a mode and supports --help", () => {
		expect(captureMigrate().code).toBe(2);
		const help = captureMigrate("--help");
		expect(help.code).toBe(0);
		expect(help.stdout).toContain("--allow-write-root");
	});

	it("--check fails while safe renames are pending and passes after --write", () => {
		const dir = fixtureDir();
		const styles = join(dir, "styles");
		expect(captureMigrate("--check", styles).code).toBe(1);

		const write = captureMigrate(
			"--write",
			"--allow-write-root",
			dir,
			styles,
		);
		expect(write.code, write.stderr).toBe(0);
		expect(readFileSync(join(styles, "legacy.scss"), "utf8")).toBe(
			"#a {\n\tz-index: 2;\n\ttext: {\n\t\tvalue: attr(name);\n\t\toffset-x: 4;\n\t}\n}\n",
		);
		expect(readFileSync(join(styles, "lossy.scss"), "utf8")).toBe(LOSSY);
		expect(readFileSync(join(styles, "ui.scss"), "utf8")).toBe(
			".button { color: red; }\n",
		);

		// Second --write is a no-op
		const secondWrite = captureMigrate(
			"--write",
			"--allow-write-root",
			dir,
			styles,
		);
		expect(secondWrite.code).toBe(0);
		expect(secondWrite.stdout).toContain("rewrote 0 files");

		expect(captureMigrate("--check", styles).code).toBe(0);
		const strict = captureMigrate("--check", "--fail-on-review", styles);
		expect(strict.code).toBe(1);
		expect(strict.stderr).toMatch(/2 declarations need manual review/);
	});

	it("refuses to write without or outside --allow-write-root (including symlinks)", () => {
		const dir = fixtureDir();
		const styles = join(dir, "styles");
		const missing = captureMigrate("--write", styles);
		expect(missing.code).toBe(2);
		expect(missing.stderr).toMatch(/--allow-write-root/);

		const elsewhere = makeTempDir("elsewhere");
		const outside = captureMigrate(
			"--write",
			"--allow-write-root",
			elsewhere,
			styles,
		);
		expect(outside.code).toBe(2);
		expect(outside.stderr).not.toMatch(/at .*\.ts:\d+/);
		expect(readFileSync(join(styles, "legacy.scss"), "utf8")).toBe(LEGACY);

		// Symlink inside allowed root pointing outside must also be refused
		const linkPath = join(elsewhere, "escaped.scss");
		symlinkSync(join(styles, "legacy.scss"), linkPath);
		const symlinkEscape = captureMigrate(
			"--write",
			"--allow-write-root",
			elsewhere,
			linkPath,
		);
		expect(symlinkEscape.code).toBe(2);
		expect(readFileSync(join(styles, "legacy.scss"), "utf8")).toBe(LEGACY);
	});

	it("--stage runtime keeps compile-stage-only renames and rejects invalid stages", () => {
		const dir = fixtureDir();
		const styles = join(dir, "styles");
		expect(
			captureMigrate(
				"--write",
				"--stage",
				"runtime",
				"--allow-write-root",
				dir,
				styles,
			).code,
		).toBe(0);
		expect(readFileSync(join(styles, "legacy.scss"), "utf8")).toBe(
			"#a {\n\tz-index: 2;\n\ttext: {\n\t\ttext: attr(name);\n\t\toffset-x: 4;\n\t}\n}\n",
		);
		expect(captureMigrate("--stage", "bogus", "--check", styles).code).toBe(
			2,
		);
	});

	it("--report writes JSON and Markdown migration plan", () => {
		const dir = fixtureDir();
		const out = join(dir, "reports");
		const result = captureMigrate(
			"--report",
			"--out",
			out,
			"--corpus",
			`fixture=${join(dir, "styles")}`,
		);
		expect(result.code, result.stderr).toBe(0);
		expect(existsSync(join(out, "migration-report.md"))).toBe(true);
		const report = JSON.parse(
			readFileSync(join(out, "migration-report.json"), "utf8"),
		) as MigrationReport;
		const summary = report.corpora[0]!.summary;
		expect(summary.files).toBe(3);
		expect(summary.byStatus).toMatchObject({
			migrated: 1,
			"needs-review": 1,
			"not-vector-style": 1,
		});
		expect(summary.changes).toBe(3);
		expect(summary.reviewFlags).toBe(2);
		expect(readFileSync(join(out, "migration-report.md"), "utf8")).toMatch(
			/lossy-pair/,
		);
	});

	it("--json prints machine-readable output and works as a Node 24 subprocess", () => {
		const dir = fixtureDir();
		const result = captureMigrate(
			"--check",
			"--json",
			"--quiet",
			join(dir, "styles"),
		);
		const parsed = JSON.parse(result.stdout) as MigrationReport;
		expect(parsed.corpora[0]!.summary.changes).toBe(3);

		const cliScript = resolve(import.meta.dirname, "cli-migrate.ts");
		const helpOutput = execFileSync(
			process.execPath,
			[cliScript, "--help"],
			{
				encoding: "utf8",
			},
		);
		expect(helpOutput).toContain("mapsight-flat-style-migrate");
	});
});

describe("mapsight-flat-style-drift CLI", () => {
	it("analyzes installed OpenLayers against workspace Mapsight sources", async () => {
		const out = makeTempDir("drift");
		const result = await captureDrift("--out", out, "--json", "--quiet");
		expect(result.code, result.stderr).toBe(0);
		expect(existsSync(join(out, "drift-report.json"))).toBe(true);
		expect(existsSync(join(out, "drift-report.md"))).toBe(true);

		const report = JSON.parse(result.stdout) as DriftReport;
		expect(report.ol.version).toMatch(/^10\./);
		expect(report.summary.flatKeys).toBeGreaterThanOrEqual(100);
		expect(report.summary.worksWithStage1).toBeGreaterThanOrEqual(80);
		expect(report.summary.worksWithStage1).toBeGreaterThan(
			report.summary.worksAsIs ?? 0,
		);
		expect(report.prefixCollisions.length).toBeGreaterThanOrEqual(6);
		expect(report.mapsight.parsedConverters).toContain("scale");
		expect(report.mapsight.parsedConverters).toContain("padding");

		const strict = await captureDrift("--fail-on-unknown", "--quiet");
		expect(strict.code).toBe(
			report.tableCoverage.unknownToTable.length > 0 ? 1 : 0,
		);
	});
});
