// Corpus audit, Zod ↔ Ajv ↔ Python agreement, and ID policy simulation
// verified on a synthetic multi-document dataset.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import path from "node:path";

import {describe, test} from "vitest";

import {auditCorpus} from "../src/audit.ts";
import {renderCorpusMarkdown} from "../src/report.ts";
import {EXAMPLE_APP, ROOT} from "../src/schemas.ts";
import {OVERLAY_ORDER, type OverlayId} from "../src/types.ts";
import {
	pythonAvailable,
	syntheticCorpusDocs,
	writeSyntheticCorpus,
} from "./support/harness.ts";

const corpusDir = writeSyntheticCorpus("audit-corpus");
const audit = auditCorpus(corpusDir, EXAMPLE_APP);
const expectedFiles = syntheticCorpusDocs().length;

describe("gate 1 — Zod ↔ generated JSON Schema", () => {
	test("audits all files in the synthetic dataset", () => {
		assert.equal(audit.corpus.files, expectedFiles);
		assert.equal(
			audit.corpus.features,
			audit.files.reduce((s, f) => s + f.features, 0),
		);
	});

	test("100 % agreement: status and rule@feature sets for every overlay column, both levels", () => {
		const g = audit.gate1.zodVsAjv;
		const bad = audit.files
			.filter((f) => !f.agreement.zodAjv)
			.map((f) => f.name);
		assert.deepEqual(bad, []);
		assert.equal(g.agreeingCells, g.cells);
		assert.equal(g.cells, expectedFiles * (OVERLAY_ORDER.length + 1));
		for (const f of audit.files) {
			for (const [o, r] of Object.entries(f.overlays)) {
				assert.equal(r.status, r.ajv, `${f.name} ${o}`);
			}
		}
	});

	test("every synthetic dataset file is valid RFC 7946 GeoJSON at contract level", () => {
		assert.deepEqual(
			audit.files
				.filter((f) => f.overlays.geojson.status === "FAIL")
				.map((f) => f.name),
			[],
		);
	});
});

describe("gate 2 — feature.id vs properties.id census and policies", () => {
	const t = audit.ids.total;

	test("cases partition all features", () => {
		const sum = Object.values(t.cases).reduce((a, b) => a + b, 0);
		assert.equal(sum, audit.corpus.features);
		assert.ok(t.cases.bothEqual > 0);
		assert.ok(t.cases.featureOnly > 0);
		assert.ok(t.cases.bothMismatch > 0);
		assert.ok(t.cases.neither > 0);
		assert.ok(t.mismatchHashSuffix > 0);
		assert.ok(t.duplicateFeatureIds > 0);
	});

	test("copy-missing and feature-wins normalisers rescue more files than loose matching", () => {
		const pol = Object.fromEntries(
			audit.ids.policies.map((p) => [p.id, p.passingFiles]),
		) as Record<string, number>;
		assert.equal(pol.C, pol.A);
		assert.ok((pol.B ?? 0) > (pol.A ?? 0));
		assert.ok((pol.B2 ?? 0) > (pol.B ?? 0));
	});

	test("renderCorpusMarkdown produces deterministic Markdown", () => {
		const md1 = renderCorpusMarkdown(audit, {
			available: false,
			cells: 0,
			agreeingCells: 0,
			mismatches: [],
			reason: "skipped in unit test",
		});
		const md2 = renderCorpusMarkdown(audit, {
			available: false,
			cells: 0,
			agreeingCells: 0,
			mismatches: [],
			reason: "skipped in unit test",
		});
		assert.equal(md1, md2);
		assert.match(md1, /# Mapsight GeoJSON profile — corpus audit/);
	});
});

describe.skipIf(!pythonAvailable())(
	"python-jsonschema audit cross-check",
	() => {
		test("Zod and python-jsonschema agree on every file × overlay cell on committed schemas/", () => {
			const raw = execFileSync(
				"python3",
				[
					"-I",
					path.join(ROOT, "scripts/py/validate_schema.py"),
					"--audit",
					path.join(ROOT, "schemas"),
					corpusDir,
				],
				{encoding: "utf8", maxBuffer: 64 * 1024 * 1024},
			);
			const py = JSON.parse(raw) as Record<
				string,
				Record<
					OverlayId,
					{detect: boolean; error: string[]; strict: string[]}
				>
			>;
			for (const file of audit.files) {
				const pyFile = py[file.name];
				assert.ok(pyFile, `missing ${file.name} in Python audit`);
				const zodFile = audit.zodIsolated[file.name]!;
				for (const overlay of OVERLAY_ORDER) {
					assert.deepEqual(
						pyFile[overlay],
						zodFile[overlay],
						`${file.name} ${overlay}`,
					);
				}
			}
		});
	},
);
