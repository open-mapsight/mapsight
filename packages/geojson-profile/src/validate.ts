// Two validation backends with one output shape (Finding[]):
//   zod — the composed Zod schema, rule id read from the issue message;
//   ajv — the generated JSON Schema, rule id read off the failing subschema's
//         `x-rule` / `x-rule-<keyword>` annotation.
import {Ajv2020, type ValidateFunction} from "ajv/dist/2020.js";

import {type ProfileRequest, detectJsonSchema} from "./compose.ts";
import {isObject} from "./dsl.ts";
import {
	type Backend,
	type BackendName,
	cachedProfile,
	finding,
	sortFindings,
	zodBackend,
} from "./findings.ts";
import {VOCABULARY, addMapsightVocabulary} from "./semantic-json.ts";
import {type JsonObject, toJsonSchema} from "./to-json-schema.ts";
import type {Finding, Level} from "./types.ts";

export {
	cachedProfile,
	findingKeys,
	sortFindings,
	zodBackend,
	zodFindings,
	type Backend,
	type BackendName,
} from "./findings.ts";
export {addMapsightVocabulary, VOCABULARY} from "./semantic-json.ts";

// --------------------------------------------------------------------- ajv

/**
 * Rule of a validator error, read off the subschema that holds the failing
 * keyword (`parent`): `x-rule-<keyword>`, then — for `required` — the missing
 * member's `x-rule-required` / `x-rule`, then `x-rule`. Every failing
 * subschema carries one (tests/schemas.test.ts lints this), so the lookup
 * works the same for Ajv (`parentSchema`) and python-jsonschema (`error.schema`)
 * and is unaffected by `$ref` indirection.
 */
export function ruleOfError(
	parent: JsonObject | undefined,
	keyword: string,
	missingProperty?: string,
): string | null {
	if (!parent || !isObject(parent)) return null;
	const kwRule = parent[`x-rule-${keyword}`];
	if (typeof kwRule === "string") return kwRule;
	if (
		keyword === "required" &&
		missingProperty &&
		isObject(parent.properties)
	) {
		const member = parent.properties[missingProperty];
		if (isObject(member)) {
			const r = member["x-rule-required"] ?? member["x-rule"];
			if (typeof r === "string") return r;
		}
	}
	return typeof parent["x-rule"] === "string" ? parent["x-rule"] : null;
}

function decodePointer(p: string): string[] {
	return p
		.replace(/^#/, "")
		.split("/")
		.slice(1)
		.map((s) =>
			decodeURIComponent(s).replaceAll("~1", "/").replaceAll("~0", "~"),
		);
}

/** Wrapper errors that only say "a sub-schema failed" — the real errors are reported separately. */
const WRAPPERS = new Set(["if"]);

export function collectAnnotationKeywords(
	schema: unknown,
	out = new Set<string>(),
): Set<string> {
	if (Array.isArray(schema)) {
		schema.forEach((s) => collectAnnotationKeywords(s, out));
	} else if (isObject(schema)) {
		for (const [k, v] of Object.entries(schema)) {
			if (k.startsWith("x-") && !(k in VOCABULARY)) out.add(k);
			collectAnnotationKeywords(v, out);
		}
	}
	return out;
}

export function newAjv(): Ajv2020 {
	// strictSchema stays on (unknown keywords throw, so the vocabulary must be registered);
	// strictTypes/strictRequired are style lints that reject idiomatic overlay subschemas.
	return new Ajv2020({
		allErrors: true,
		verbose: true,
		strictSchema: true,
		strictNumbers: true,
		strictTypes: false,
		strictTuples: false,
		strictRequired: false,
		allowUnionTypes: true,
		validateFormats: false,
	});
}

const ajv = newAjv();
const annotationKeywords = new Set<string>(["x-rule", "x-mapsight-profile"]);
addMapsightVocabulary(ajv, annotationKeywords);

const compiled = new Map<string, {schema: JsonObject; fn: ValidateFunction}>();

export function jsonSchemaFor(req: ProfileRequest): JsonObject {
	return compiledFor(req).schema;
}

function compiledFor(req: ProfileRequest) {
	const profile = cachedProfile(req);
	const key =
		profile.key + (req.preserveOrder ? `#${req.overlays.join(",")}` : "");
	let c = compiled.get(key);
	if (!c) {
		const schema = toJsonSchema(profile);
		for (const k of collectAnnotationKeywords(schema)) {
			if (!ajv.getKeyword(k)) ajv.addKeyword({keyword: k});
		}
		const {$id: _id, ...body} = schema;
		c = {schema, fn: ajv.compile(body)};
		compiled.set(key, c);
	}
	return c;
}

export function ajvFindingsFor(fn: ValidateFunction, doc: unknown): Finding[] {
	if (fn(doc)) return [];
	const out: Finding[] = [];
	for (const e of fn.errors ?? []) {
		if (WRAPPERS.has(e.keyword)) continue;
		const keyword = e.keyword;
		const params = isObject(e.params) ? e.params : {};
		const missingProperty =
			typeof params.missingProperty === "string"
				? params.missingProperty
				: undefined;
		const parent = isObject(e.parentSchema) ? e.parentSchema : undefined;
		const rule = ruleOfError(parent, keyword, missingProperty);
		const path: Array<string | number> = decodePointer(
			`#${e.instancePath}`,
		).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
		if (keyword === "required" && missingProperty !== undefined) {
			path.push(missingProperty);
		}
		out.push(
			finding(
				rule ?? `unmapped:${e.keyword}`,
				path,
				`${e.keyword}: ${e.message ?? ""}`,
			),
		);
	}
	return sortFindings(out);
}

const detectFns = new Map<string, ValidateFunction>();

export const ajvBackend: Backend = {
	name: "ajv",
	validate(req, doc) {
		const c = compiledFor(req);
		return ajvFindingsFor(c.fn, doc);
	},
	detect(overlay, doc, options = {}) {
		const key = `${overlay}|${options.app?.name ?? ""}`;
		let fn = detectFns.get(key);
		if (!fn) {
			fn = ajv.compile(detectJsonSchema(overlay, options));
			detectFns.set(key, fn);
		}
		return Boolean(fn(doc));
	},
};

export const BACKENDS: Record<BackendName, Backend> = {
	zod: zodBackend,
	ajv: ajvBackend,
};

export type {Level};
