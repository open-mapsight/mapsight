// Seeded-invalid suite: every fixture must trip exactly its rule — at the
// expected feature — in Zod, in Ajv on the generated JSON Schema and in
// python-jsonschema; warnings must never leak into the contract level.
import assert from "node:assert/strict";
import path from "node:path";

import {describe, test} from "vitest";

import {allRules} from "../src/overlays/index.ts";
import {
	ALL_OVERLAYS,
	FIXTURE_DIR,
	type Run,
	keysBoth,
	manifest,
	optionsOf,
	pythonAvailable,
	pythonKeys,
	readJson,
	rulesOf,
} from "./support/harness.ts";

const {seed, fixtures} = manifest();
const seedDoc = readJson(path.join(FIXTURE_DIR, seed));
const loc = (at: number | null) => (at === null ? "root" : String(at));

describe("seed", () => {
	for (const level of ["error", "strict"] as const) {
		test(`valid seed is clean under every overlay at ${level} level (Zod + Ajv)`, () => {
			const run: Run = {
				overlays: ALL_OVERLAYS,
				level,
				options: optionsOf({
					options: {listIcons: true, app: "example-app"},
				}),
			};
			assert.deepEqual(keysBoth(run, seedDoc), {zod: [], ajv: []});
		});
	}
});

describe("coverage", () => {
	test("every registry rule has at least one seeded-invalid fixture", () => {
		const covered = new Set(fixtures.map((f) => f.rule));
		const missing = allRules()
			.map((r) => r.id)
			.filter((id) => !covered.has(id));
		assert.deepEqual(missing, []);
		assert.equal(covered.size, allRules().length);
	});
});

type Expect = {run: Run; want: (keys: string[]) => void; label: string};

function expectationsFor(f: (typeof fixtures)[number]): Expect[] {
	const options = optionsOf(f);
	const target = `${f.rule}@${loc(f.at)}`;
	const isolated = (level: "error" | "strict"): Run => ({
		overlays: [f.overlay],
		level,
		options,
	});
	const composedOverlays = ALL_OVERLAYS.filter(
		(o) => o !== "app-style" || Boolean(options.app),
	);
	const out: Expect[] = [];
	if (f.severity === "error") {
		out.push({
			label: "isolated/error",
			run: isolated("error"),
			want: (k) => assert.deepEqual(k, [target]),
		});
	} else {
		out.push({
			label: "isolated/error (warning must not fail the contract)",
			run: isolated("error"),
			want: (k) => assert.deepEqual(k, []),
		});
	}
	out.push({
		label: "isolated/strict",
		run: isolated("strict"),
		want: (k) => {
			assert.ok(
				k.includes(target),
				`missing ${target} in ${k.join(", ")}`,
			);
			assert.deepEqual(rulesOf(k), [f.rule, ...f.strictAlso].sort());
		},
	});
	out.push({
		label: "composed/strict",
		run: {overlays: composedOverlays, level: "strict", options},
		want: (k) => {
			assert.ok(
				k.includes(target),
				`missing ${target} in ${k.join(", ")}`,
			);
			assert.deepEqual(
				rulesOf(k),
				[
					...new Set([f.rule, ...f.strictAlso, ...f.composedAlso]),
				].sort(),
			);
		},
	});
	return out;
}

describe("seeded-invalid fixtures (Zod + Ajv)", () => {
	for (const f of fixtures) {
		test(`${f.id} — ${f.what}`, () => {
			const doc = readJson(path.join(FIXTURE_DIR, f.file));
			for (const e of expectationsFor(f)) {
				const {zod, ajv} = keysBoth(e.run, doc);
				assert.deepEqual(ajv, zod, `${e.label}: Ajv and Zod disagree`);
				e.want(zod);
			}
		});
	}
});

describe.skipIf(!pythonAvailable())(
	"seeded-invalid fixtures (python-jsonschema)",
	() => {
		test("every fixture trips the same rule@feature keys in Python", () => {
			const items: Array<{
				id: string;
				run: Run;
				doc: string;
				want: Expect["want"];
			}> = [];
			for (const f of fixtures) {
				expectationsFor(f).forEach((e, i) =>
					items.push({
						id: `${f.id}|${i}`,
						run: e.run,
						doc: path.join(FIXTURE_DIR, f.file),
						want: e.want,
					}),
				);
			}
			const py = pythonKeys(items);
			const failures: string[] = [];
			for (const it of items) {
				try {
					it.want(py.get(it.id) ?? ["<missing>"]);
				} catch (e) {
					failures.push(
						`${it.id}: ${(e as Error).message.split("\n")[0] ?? ""}`,
					);
				}
			}
			assert.deepEqual(failures, []);
			assert.equal(py.size, items.length);
		});
	},
);
