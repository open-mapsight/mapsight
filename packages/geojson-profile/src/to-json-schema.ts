// JSON Schema (draft 2020-12) generation from the composed Zod profile.
//
// `z.toJSONSchema` does the conversion. Three semantics-preserving rewrites
// then make the output friendly for diagnostics in *any* validator:
//   1. oneOf over a discriminated union → `properties.type.enum` + if/then
//      dispatch, so only the matching geometry branch reports errors;
//   2. anyOf [X, {type: "null"}] → X with "null" added to its type list;
//   3. nested allOf without siblings are flattened, `additionalProperties: {}`
//      (Zod's loose objects) is dropped.
// tests/schemas.test.ts checks the rewritten schema against the raw Zod
// conversion on all fixtures (same verdicts).
import * as z from "zod";

import type {Profile} from "./compose.ts";
import {isObject} from "./dsl.ts";
import {OVERLAYS} from "./overlays/index.ts";
import {PACKAGE_NAME} from "./version.ts";

export type JsonObject = Record<string, unknown>;

export function rawJsonSchema(profile: Profile): JsonObject {
	return z.toJSONSchema(profile.schema, {
		target: "draft-2020-12",
		reused: "inline",
		unrepresentable: "any",
		cycles: "ref",
	});
}

function isPlainNull(s: unknown): boolean {
	return isObject(s) && Object.keys(s).length === 1 && s.type === "null";
}

function discriminatorConst(branch: unknown): string | undefined {
	if (!isObject(branch)) return undefined;
	const props = branch.properties;
	if (!isObject(props)) return undefined;
	const typeSchema = props.type;
	if (!isObject(typeSchema)) return undefined;
	return typeof typeSchema.const === "string" ? typeSchema.const : undefined;
}

function rewrite(node: unknown): unknown {
	if (Array.isArray(node)) return node.map(rewrite);
	if (!isObject(node)) return node;
	let n: JsonObject = {};
	for (const [k, v] of Object.entries(node)) n[k] = rewrite(v);

	// 1. discriminated union dispatch
	if (
		Array.isArray(n.oneOf) &&
		n.oneOf.length > 1 &&
		n.oneOf.every((b) => discriminatorConst(b) !== undefined)
	) {
		const {oneOf, ...rest} = n;
		const branches = oneOf as JsonObject[];
		const values = branches.map((b) => discriminatorConst(b)!);
		const typeRule = rest["x-rule-enum"] ?? rest["x-rule"];
		const existingAllOf: unknown[] = Array.isArray(rest.allOf)
			? (rest.allOf as unknown[])
			: [];
		n = {
			...rest,
			type: "object",
			required: ["type"],
			properties: {
				type: {
					enum: values,
					...(typeof typeRule === "string"
						? {"x-rule": typeRule}
						: {}),
				},
			},
			allOf: [
				...existingAllOf,
				...branches.map((b) => ({
					if: {
						type: "object",
						required: ["type"],
						properties: {type: {const: discriminatorConst(b)}},
					},
					then: b,
				})),
			],
		};
	}

	// 2. nullable collapse
	if (
		Array.isArray(n.anyOf) &&
		n.anyOf.length === 2 &&
		n.anyOf.some(isPlainNull)
	) {
		const other: unknown = (n.anyOf as unknown[]).find(
			(b) => !isPlainNull(b),
		);
		if (
			isObject(other) &&
			other.type !== undefined &&
			other.const === undefined &&
			other.enum === undefined
		) {
			const {anyOf: _drop, ...rest} = n;
			const types = Array.isArray(other.type)
				? (other.type as unknown[])
				: [other.type];
			n = {...other, ...rest, type: [...new Set([...types, "null"])]};
		}
	}

	// 3. tidy
	if (Array.isArray(n.allOf)) {
		const flat: unknown[] = [];
		for (const m of n.allOf as unknown[]) {
			if (
				isObject(m) &&
				Object.keys(m).length === 1 &&
				Array.isArray(m.allOf)
			) {
				flat.push(...(m.allOf as unknown[]));
			} else {
				flat.push(m);
			}
		}
		n.allOf = flat;
	}
	if (
		isObject(n.additionalProperties) &&
		Object.keys(n.additionalProperties).length === 0
	) {
		delete n.additionalProperties;
	}
	return n;
}

export const SCHEMA_BASE_ID =
	"https://open-mapsight.org/schemas/geojson-profile/";

export function schemaFileName(
	profile: Pick<Profile, "overlays" | "level" | "key">,
	name?: string,
): string {
	const base =
		name ?? profile.overlays.filter((o) => o !== "geojson").join("+");
	return `${base || "geojson"}${profile.level === "strict" ? ".strict" : ""}.schema.json`;
}

export function toJsonSchema(
	profile: Profile,
	opts: {name?: string; title?: string; idPath?: string} = {},
): JsonObject {
	const raw = rawJsonSchema(profile);
	const body = rewrite(raw) as JsonObject;
	delete body.$schema;
	const overlays = profile.overlays;
	const title =
		opts.title ??
		`Mapsight GeoJSON profile: ${overlays.map((o) => OVERLAYS[o].title).join(" + ")}${profile.level === "strict" ? " (strict)" : ""}`;
	return {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		$id:
			SCHEMA_BASE_ID +
			(opts.idPath ?? schemaFileName(profile, opts.name)),
		title,
		description:
			profile.level === "strict"
				? "Contract plus warnings (data-provider strict mode). A document valid here passes the profile without warnings."
				: "Contract level: a document invalid here FAILS the profile. Keywords x-mapsight-* belong to the Mapsight semantic vocabulary (see README.md); x-rule* are annotations naming the rule a subschema enforces.",
		"x-mapsight-profile": {
			key: profile.key,
			overlays,
			level: profile.level,
			generator: PACKAGE_NAME,
		},
		...body,
	};
}

/** Stable text form used for files and determinism checks. */
export function stringifySchema(schema: JsonObject): string {
	return `${JSON.stringify(schema, null, 2)}\n`;
}
