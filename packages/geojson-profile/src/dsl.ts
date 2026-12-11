// Rule wiring shared by every overlay.
//
// Each Zod node that can fail carries a *rule spec*: a default rule id plus
// optional per-keyword overrides. The same spec produces
//   - a Zod `error` callback, so every Zod issue message starts with `[rule.id]`
//   - JSON Schema annotations (`x-rule`, `x-rule-<keyword>`), so every Ajv /
//     python-jsonschema error can be walked back to the same rule id.
// Keyword names are JSON Schema keywords; Zod issue codes are mapped onto
// them in `keywordForIssue`.
import * as z from "zod";

export type JsonKeyword =
	| "type"
	| "required"
	| "const"
	| "enum"
	| "minItems"
	| "maxItems"
	| "minLength"
	| "maxLength"
	| "minimum"
	| "maximum"
	| "pattern"
	| "additionalProperties"
	| "not"
	| "anyOf"
	| "then"
	| `x-mapsight-${string}`;

export type RuleSpec =
	string | ({_: string} & Partial<Record<JsonKeyword, string>>);

export const RULE_MESSAGE = /^\[([A-Za-z0-9.-]+)\] /;

/** Human text per rule id, filled by the rule registry at import time. */
const titles = new Map<string, string>();
export function registerRuleTitle(id: string, title: string): void {
	titles.set(id, title);
}

export function ruleMessage(id: string, detail?: string): string {
	const title = titles.get(id) ?? id;
	return detail ? `[${id}] ${title} (${detail})` : `[${id}] ${title}`;
}

type AnyIssue = {
	code?: string;
	origin?: string;
	input?: unknown;
	params?: {keyword?: string};
};

export function keywordForIssue(iss: AnyIssue): JsonKeyword | undefined {
	switch (iss.code) {
		case "invalid_type":
			return iss.input === undefined ? "required" : "type";
		case "too_small":
			return iss.origin === "array"
				? "minItems"
				: iss.origin === "string"
					? "minLength"
					: "minimum";
		case "too_big":
			return iss.origin === "array"
				? "maxItems"
				: iss.origin === "string"
					? "maxLength"
					: "maximum";
		case "invalid_format":
			return "pattern";
		case "invalid_value":
			return "const";
		case "unrecognized_keys":
			return "additionalProperties";
		case "invalid_union":
			// Discriminated unions become `properties.type.enum` in JSON Schema.
			return "enum";
		case "custom":
			return iss.params?.keyword as JsonKeyword | undefined;
		default:
			return undefined;
	}
}

export function ruleFor(
	spec: RuleSpec,
	keyword: JsonKeyword | undefined,
): string {
	if (typeof spec === "string") return spec;
	return (keyword && spec[keyword]) || spec._;
}

/** Zod `error` param for a rule spec. */
export function on(spec: RuleSpec): {error: (iss: AnyIssue) => string} {
	return {error: (iss) => ruleMessage(ruleFor(spec, keywordForIssue(iss)))};
}

/** JSON Schema annotations for a rule spec. */
export function tag(spec: RuleSpec): Record<string, string> {
	if (typeof spec === "string") return {"x-rule": spec};
	const meta: Record<string, string> = {"x-rule": spec._};
	for (const [k, v] of Object.entries(spec)) {
		if (k !== "_" && v) meta[`x-rule-${k}`] = v;
	}
	return meta;
}

export function isObject(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Run checks even when earlier issues exist (Ajv runs with allErrors, too). */
const ALWAYS = {when: () => true} as const;

/**
 * A check = Zod runtime logic + its exact JSON Schema translation.
 * Checks are attached to a schema with `withChecks`, which puts every JSON
 * translation into the node's `allOf`, each member carrying its own `x-rule`.
 */
export interface Check {
	rule: string;
	json: Record<string, unknown>;
	zod: z.core.$ZodCheck<unknown>;
}

/**
 * Type-conditional check: like a JSON Schema keyword it is vacuous for values
 * it does not apply to, so an overlay never re-reports a type error owned by
 * another layer.
 */
export function check(
	rule: string,
	keyword: JsonKeyword,
	json: Record<string, unknown>,
	ok: (v: unknown) => boolean,
): Check {
	return {
		rule,
		json: deepTag(json, rule),
		zod: z.superRefine((v, ctx) => {
			if (v === undefined || ok(v)) return;
			ctx.addIssue({
				code: "custom",
				message: ruleMessage(rule),
				params: {keyword},
				input: v,
			});
		}, ALWAYS),
	};
}

/**
 * A semantic check that standard JSON Schema 2020-12 cannot express
 * (cross-member equality, uniqueness by member, ring closure, winding).
 * The JSON side gets an `x-mapsight-*` vocabulary keyword; its independent
 * implementations live in `src/semantic-json.ts` (Ajv) and
 * `scripts/py/validate_schema.py` (python-jsonschema).
 */
export function semantic(
	keyword: `x-mapsight-${string}`,
	rule: string,
	find: (
		value: unknown,
	) => Array<{path: (string | number)[]; detail?: string}>,
): Check {
	return {
		rule,
		json: {[keyword]: true, "x-rule": rule},
		zod: z.superRefine((v, ctx) => {
			for (const hit of find(v)) {
				ctx.addIssue({
					code: "custom",
					message: ruleMessage(rule, hit.detail),
					path: hit.path,
					params: {keyword},
					input: v,
				});
			}
		}, ALWAYS),
	};
}

/** Containers whose values are maps of name → subschema (not subschemas themselves). */
const SCHEMA_MAPS = new Set([
	"properties",
	"patternProperties",
	"$defs",
	"dependentSchemas",
]);

/**
 * Put `x-rule` on every subschema of a check's JSON translation, so whichever
 * nested subschema a validator reports (then-branch, anyOf branch, ...) names
 * the rule directly — no schema-path walking needed.
 */
export function deepTag(
	json: Record<string, unknown>,
	rule: string,
): Record<string, unknown> {
	const visit = (node: unknown, isSchema: boolean): unknown => {
		if (Array.isArray(node)) return node.map((n) => visit(n, isSchema));
		if (!isObject(node)) return node;
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(node)) {
			if (!isSchema) out[k] = visit(v, true);
			else if (SCHEMA_MAPS.has(k)) out[k] = visit(v, false);
			else if (
				k === "required" ||
				k === "enum" ||
				k === "const" ||
				k.startsWith("x-")
			)
				out[k] = v;
			else out[k] = visit(v, true);
		}
		if (isSchema && out["x-rule"] === undefined) out["x-rule"] = rule;
		return out;
	};
	return visit(json, true) as Record<string, unknown>;
}

/** Attach checks to a schema; the JSON translations land in `allOf`. */
export function withChecks<T extends z.ZodType>(
	schema: T,
	checks: Check[],
	meta: Record<string, unknown> = {},
): T {
	let out: z.ZodType = schema;
	if (checks.length) {
		out = out.check(...checks.map((c) => c.zod));
	}
	const allOf = checks.map((c) => c.json);
	return out.meta(allOf.length ? {...meta, allOf} : meta) as T;
}

/** A check used as a member schema (e.g. a warning that only applies to strings). */
export function asSchema(c: Check): z.ZodType {
	return withChecks(z.unknown(), [c]);
}

// --- ready-made checks ------------------------------------------------------

/** String values must match `re` (other types pass). */
export function whenString(rule: string, re: RegExp): Check {
	return check(
		rule,
		"pattern",
		{pattern: re.source},
		(v) => typeof v !== "string" || re.test(v),
	);
}

/** String values must NOT contain `re` (other types pass); emitted as a look-ahead pattern. */
export function whenStringLacks(rule: string, re: RegExp): Check {
	const pattern = `^(?![\\s\\S]*(?:${re.source}))`;
	const full = new RegExp(pattern);
	return check(
		rule,
		"pattern",
		{pattern},
		(v) => typeof v !== "string" || full.test(v),
	);
}

/** Values of JSON type `t` are rejected. */
export function notType(rule: string, t: "null" | "number"): Check {
	return check(rule, "not", {not: {type: t}}, (v) =>
		t === "null" ? v !== null : typeof v !== "number",
	);
}

/** Any value is rejected (the member must be absent). */
export function absent(rule: string): Check {
	return check(rule, "not", {not: {}}, () => false);
}

/** The member must be present; any value is fine (type rules live elsewhere). */
export function present(rule: string): z.ZodType {
	// abort: false — z.custom aborts by default, which would also silence the
	// `when` checks of every ancestor (Zod skips them on explicit aborts).
	return z
		.custom((v) => v !== undefined, {...on(rule), abort: false})
		.meta({"x-rule": rule});
}
