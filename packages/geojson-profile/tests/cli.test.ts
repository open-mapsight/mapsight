import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import {describe, test} from "vitest";

import {EXAMPLE_APP_PATH, ROOT} from "../src/schemas.ts";
import {
	FIXTURE_DIR,
	scratch,
	syntheticCorpusDocs,
	writeSyntheticCorpus,
} from "./support/harness.ts";

const CLI_ENTRY = path.join(ROOT, "src/cli.ts");
const run = (...args: string[]) =>
	spawnSync(process.execPath, [CLI_ENTRY, ...args], {encoding: "utf8"});

const corpusDir = writeSyntheticCorpus("cli-corpus");
const C = (n: string) => path.join(corpusDir, n);
const corpusCount = syntheticCorpusDocs().length;

describe("mapsight-geojson-profile CLI", () => {
	test("PASS file exits 0, FAIL file exits 1, missing file exits 2", () => {
		assert.equal(run("validate", C("core-only.geojson")).status, 0);
		const fail = run("validate", C("mismatched-ids.geojson"));
		assert.equal(fail.status, 1);
		assert.match(fail.stdout, /core\.id\.match ×2/);
		assert.equal(run("validate", "/nonexistent.geojson").status, 2);
		assert.equal(run("frobnicate").status, 2);
	});

	test("--fail-on warning turns WARN into exit 1", () => {
		assert.equal(run("validate", C("warnings-only.geojson")).status, 0);
		assert.equal(
			run("validate", C("warnings-only.geojson"), "--fail-on", "warning")
				.status,
			1,
		);
	});

	test("--backend both cross-checks Zod and Ajv on a directory", () => {
		const r = run("validate", corpusDir, "--backend", "both");
		assert.equal(r.status, 1, r.stderr);
		assert.equal((r.stdout.match(/zod=ajv ✓/g) ?? []).length, corpusCount);
		assert.match(
			r.stdout,
			new RegExp(
				`${corpusCount} file\\(s\\): \\d+ FAIL, \\d+ WARN, \\d+ PASS`,
			),
		);
	});

	test("JSON report is deterministic and machine-readable", () => {
		const dir = scratch("cli-json");
		const a = path.join(dir, "a.json");
		const b = path.join(dir, "b.json");
		run("validate", corpusDir, "--format", "json", "--out", a);
		run("validate", corpusDir, "--format", "json", "--out", b);
		assert.equal(fs.readFileSync(a, "utf8"), fs.readFileSync(b, "utf8"));
		const rep = JSON.parse(fs.readFileSync(a, "utf8")) as {
			files: Array<{file: string; overlays: {core: {status: string}}}>;
		};
		assert.equal(rep.files.length, corpusCount);
		assert.equal(
			rep.files.find((f) => f.file.endsWith("/no-ids.geojson"))?.overlays
				.core.status,
			"FAIL",
		);
	});

	test("Markdown report has the overlay matrix", () => {
		const r = run("validate", C("warnings-only.geojson"), "--format", "md");
		assert.match(r.stdout, /\| File \| GeoJSON \| Core \|/);
		assert.match(r.stdout, /traffic-style\.icon\.known/);
	});

	test("explicit overlays and the app profile", () => {
		const r = run(
			"validate",
			C("clean-full.geojson"),
			"--overlays",
			"core,app-style",
			"--app",
			EXAMPLE_APP_PATH,
		);
		assert.equal(r.status, 0, r.stdout + r.stderr);
		assert.match(r.stdout, /app PASS/);
		assert.equal(
			run(
				"validate",
				C("no-ids.geojson"),
				"--overlays",
				"core,warp-drive",
			).status,
			2,
		);
		assert.equal(
			run("validate", C("no-ids.geojson"), "--overlays", "app-style")
				.status,
			2,
		);
	});

	test("normalize copies the missing id side so a feature.id-only file passes core", () => {
		const dir = scratch("cli-normalize");
		const out = path.join(dir, "normalized.geojson");
		const n = run("normalize", C("missing-prop-id.geojson"), "--out", out);
		assert.match(n.stderr, /6 feature\(s\) changed/);
		assert.equal(
			run("validate", C("missing-prop-id.geojson"), "--overlays", "core")
				.status,
			1,
		);
		assert.equal(run("validate", out, "--overlays", "core").status, 0);
	});

	test("schema prints a draft 2020-12 schema; rules lists the registry", () => {
		const s = JSON.parse(
			run(
				"schema",
				"--overlays",
				"core,traffic-style",
				"--level",
				"strict",
			).stdout,
		) as {$schema: string; "x-mapsight-profile": {overlays: string[]}};
		assert.equal(s.$schema, "https://json-schema.org/draft/2020-12/schema");
		assert.deepEqual(s["x-mapsight-profile"].overlays, [
			"geojson",
			"core",
			"traffic-style",
		]);
		const rules = JSON.parse(
			run("rules", "--format", "json").stdout,
		) as unknown[];
		assert.equal(rules.length, 59);
	});

	test("schemas --check reports the committed set as current", () => {
		const r = run("schemas", "--check");
		assert.equal(r.status, 0, r.stderr);
	});

	test("seeded-invalid fixtures fail through the CLI too", () => {
		const r = run(
			"validate",
			path.join(FIXTURE_DIR, "invalid/core.id.match.geojson"),
		);
		assert.equal(r.status, 1);
		assert.match(r.stdout, /core\.id\.match ×1/);
	});
});
