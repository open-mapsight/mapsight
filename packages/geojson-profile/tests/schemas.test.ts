// Contract tests for the generated JSON Schema artifacts.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import {Ajv2020, type ValidateFunction} from "ajv/dist/2020.js";
import {describe, test} from "vitest";

import {composeProfile, profileKey} from "../src/compose.ts";
import {allRules} from "../src/overlays/index.ts";
import {KNOWN_ICON_IDS} from "../src/overlays/style.ts";
import {EXAMPLE_APP, ROOT, buildSchemaFiles} from "../src/schemas.ts";
import {VOCABULARY} from "../src/semantic-json.ts";
import {
	type JsonObject,
	SCHEMA_BASE_ID,
	rawJsonSchema,
	toJsonSchema,
} from "../src/to-json-schema.ts";
import type {OverlayId} from "../src/types.ts";
import {collectAnnotationKeywords} from "../src/validate.ts";
import {
	FIXTURE_DIR,
	manifest,
	pythonAvailable,
	readJson,
	syntheticCorpusDocs,
} from "./support/harness.ts";

const files = buildSchemaFiles();
const schemas = files
	.filter((f) => f.path.endsWith(".schema.json"))
	.map((f) => ({
		path: f.path,
		kind: f.kind,
		json: JSON.parse(f.content) as JsonObject,
	}));

function plainAjv(): Ajv2020 {
	return new Ajv2020({allErrors: true, strict: false, allowUnionTypes: true});
}

describe("artifacts", () => {
	test("committed schemas/ matches a fresh generation (no drift)", () => {
		for (const f of files) {
			const committed = fs.readFileSync(
				path.join(ROOT, "schemas", f.path),
				"utf8",
			);
			assert.equal(
				committed,
				f.content,
				`${f.path} is stale — run node scripts/gen-schemas.ts`,
			);
		}
	});

	test("every schema is valid draft 2020-12 (Ajv meta-schema)", () => {
		const ajv = plainAjv();
		for (const s of schemas) {
			assert.equal(
				ajv.validateSchema(s.json),
				true,
				`${s.path}: ${ajv.errorsText()}`,
			);
			assert.ok(
				typeof s.json.$id === "string" &&
					s.json.$id.startsWith(SCHEMA_BASE_ID),
				`${s.path}: unexpected $id ${String(s.json.$id)}`,
			);
		}
	});

	test.skipIf(!pythonAvailable())(
		"every schema passes python-jsonschema check_schema",
		() => {
			const script =
				"import json,sys\nfrom jsonschema import Draft202012Validator as V\nfor p in sys.argv[1:]:\n    V.check_schema(json.load(open(p)))\nprint(len(sys.argv)-1)";
			const out = execFileSync(
				"python3",
				[
					"-I",
					"-c",
					script,
					...schemas.map((s) => path.join(ROOT, "schemas", s.path)),
				],
				{encoding: "utf8"},
			);
			assert.equal(Number(out.trim()), schemas.length);
		},
	);

	test("named profile schemas exist (core, ui-feature-list, ui-tags, traffic-style, full)", () => {
		for (const name of [
			"mapsight-core",
			"mapsight-ui-feature-list",
			"mapsight-ui-tags",
			"mapsight-traffic-style",
			"mapsight-full",
		]) {
			assert.ok(
				files.some((f) => f.path === `profiles/${name}.schema.json`),
				name,
			);
		}
	});

	test("traffic-style icon registry snapshot includes current icons and excludes search aliases", () => {
		assert.ok(KNOWN_ICON_IDS.includes("ort"));
		assert.ok(KNOWN_ICON_IDS.includes("ampel"));
		assert.ok(KNOWN_ICON_IDS.includes("fa-crow"));
		assert.ok(KNOWN_ICON_IDS.includes("fa-helicopter"));
		assert.ok(!KNOWN_ICON_IDS.includes("poi"));
	});
});

describe("rule annotations", () => {
	const VALIDATING = [
		"type",
		"const",
		"enum",
		"required",
		"minItems",
		"maxItems",
		"minLength",
		"maxLength",
		"minimum",
		"maximum",
		"pattern",
		"additionalProperties",
		"not",
		"anyOf",
		"oneOf",
		"uniqueItems",
		...Object.keys(VOCABULARY),
	];

	test("every subschema with a validating keyword names its rule (x-rule or x-rule-<keyword>)", () => {
		const offenders: string[] = [];
		const visit = (node: unknown, where: string, isSchema: boolean) => {
			if (Array.isArray(node)) {
				node.forEach((n, i) => visit(n, `${where}/${i}`, isSchema));
				return;
			}
			if (!node || typeof node !== "object") return;
			const o = node as Record<string, unknown>;
			if (isSchema) {
				for (const kw of VALIDATING) {
					if (!(kw in o)) continue;
					if (kw === "additionalProperties" && o[kw] !== false)
						continue;
					// `if` conditions never surface as errors; propertyNames {type: string} cannot fail on JSON keys.
					if (/\/if(\/|$)|\/propertyNames$/.test(where)) continue;
					if (!o["x-rule"] && !o[`x-rule-${kw}`])
						offenders.push(`${where} (${kw})`);
				}
			}
			for (const [k, v] of Object.entries(o)) {
				if (
					["properties", "$defs", "patternProperties"].includes(k) &&
					isSchema
				)
					visit(v, `${where}/${k}`, false);
				else if (
					[
						"required",
						"enum",
						"const",
						"x-mapsight-profile",
					].includes(k) ||
					k.startsWith("x-rule")
				)
					continue;
				else visit(v, `${where}/${k}`, true);
			}
		};
		for (const s of schemas.filter((s) => s.kind !== "detect")) {
			visit(s.json, s.path, true);
		}
		assert.deepEqual(offenders.slice(0, 10), []);
	});

	test("every registry rule is annotated somewhere in the generated schemas", () => {
		const text = schemas.map((s) => JSON.stringify(s.json)).join("\n");
		const withListIcons = JSON.stringify(
			toJsonSchema(
				composeProfile({
					overlays: ["feature-list"],
					level: "strict",
					options: {listIcons: true},
				}),
			),
		);
		const missing = allRules()
			.map((r) => r.id)
			.filter(
				(id) =>
					!text.includes(`"${id}"`) &&
					!withListIcons.includes(`"${id}"`),
			);
		assert.deepEqual(missing, []);
	});

	test("every semantic rule is backed by exactly one vocabulary keyword", () => {
		const semantic = allRules()
			.filter((r) => r.kind === "semantic")
			.map((r) => r.id)
			.sort();
		assert.deepEqual(
			Object.values(VOCABULARY)
				.map((v) => v.rule)
				.sort(),
			semantic,
		);
	});
});

describe("rewrites preserve semantics", () => {
	const GENERIC: OverlayId[] = [
		"core",
		"ui-common",
		"feature-list",
		"tag-switcher",
		"traffic-style",
		"app-style",
	];
	const docs = [
		...manifest().fixtures.map((f) =>
			readJson(path.join(FIXTURE_DIR, f.file)),
		),
		...syntheticCorpusDocs().map((d) => d.doc),
	];

	test("raw z.toJSONSchema output and the rewritten schema give the same verdicts", () => {
		for (const level of ["error", "strict"] as const) {
			const p = composeProfile({
				overlays: GENERIC,
				level,
				options: {app: EXAMPLE_APP, listIcons: true},
			});
			const raw = rawJsonSchema(p);
			const {$id: _a, ...rewritten} = toJsonSchema(p);
			const make = (schema: object) => {
				const ajv = plainAjv();
				for (const k of collectAnnotationKeywords(schema)) {
					if (!ajv.getKeyword(k)) ajv.addKeyword({keyword: k});
				}
				// the vocabulary keywords evaluate to true here: this test is about the rewrites only
				return ajv.compile(schema);
			};
			const a = make(raw);
			const b = make(rewritten);
			docs.forEach((d, i) =>
				assert.equal(b(d), a(d), `doc ${i} ${level}`),
			);
		}
	});

	test("the vocabulary gap: a validator that ignores x-mapsight-* misses exactly the semantic-rule fixtures", () => {
		const ajv = plainAjv();
		for (const k of Object.keys(VOCABULARY)) {
			if (!ajv.getKeyword(k)) ajv.addKeyword({keyword: k});
		}
		const validators = new Map<string, ValidateFunction>();
		const missed: string[] = [];
		for (const f of manifest().fixtures) {
			const level = f.severity === "warning" ? "strict" : "error";
			const options = {
				app: f.options.app ? EXAMPLE_APP : undefined,
				listIcons: f.options.listIcons,
			};
			const key = profileKey([f.overlay], level, options);
			let validate = validators.get(key);
			if (!validate) {
				const p = composeProfile({
					overlays: [f.overlay],
					level,
					options,
				});
				const {$id: _id, ...schema} = toJsonSchema(p);
				for (const k of collectAnnotationKeywords(schema)) {
					if (!ajv.getKeyword(k)) ajv.addKeyword({keyword: k});
				}
				validate = ajv.compile(schema);
				validators.set(key, validate);
			}
			if (validate(readJson(path.join(FIXTURE_DIR, f.file)))) {
				missed.push(f.rule);
			}
		}
		const semantic = allRules()
			.filter((r) => r.kind === "semantic")
			.map((r) => r.id);
		assert.deepEqual([...new Set(missed)].sort(), semantic.sort());
	});
});
