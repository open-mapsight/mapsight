// Composes overlays into one Zod FeatureCollection schema.
//
// Composition model: the GeoJSON base owns the skeleton (collection → features
// → feature → properties). Every overlay contributes member specs and checks
// at those four nodes. Merging is a per-member conjunction (Zod intersection
// = JSON Schema allOf), so composition is commutative, idempotent and only
// ever adds constraints. Overlays are applied in canonical registry order so
// the generated schema text is deterministic regardless of request order.
import * as z from "zod";

import {
	type Check,
	check,
	isObject,
	on,
	present,
	tag,
	withChecks,
} from "./dsl.ts";
import {R as G} from "./overlays/geojson.ts";
import {OVERLAYS, OVERLAY_ORDER} from "./overlays/index.ts";
import type {
	AppPropertyDecl,
	KeySpec,
	Level,
	NodeContribution,
	OverlayId,
	ProfileOptions,
} from "./types.ts";

// Zod's JIT object parser uses `new Function`; disable JIT so schemas work
// under strict CSP environments without `'unsafe-eval'`.
z.config({jitless: true});

export interface ProfileRequest {
	overlays: readonly OverlayId[];
	level?: Level;
	options?: ProfileOptions;
	/** Keep the request order instead of the canonical one (used to test commutativity). */
	preserveOrder?: boolean;
}

export interface Profile {
	key: string;
	overlays: OverlayId[];
	level: Level;
	options: ProfileOptions;
	schema: z.ZodType;
}

function intersectAll(parts: z.ZodType[]): z.ZodType {
	return parts.reduce((a, b) => z.intersection(a, b));
}

function keySchema(specs: KeySpec[]): z.ZodType {
	const schemas = specs.flatMap((s) => (s.schema ? [s.schema] : []));
	// The first presence rule lives on the member (JSON `required`); further
	// ones become object-level checks (see buildObject) so each still reports.
	const presence = specs.find((s) => s.presence)?.presence;
	if (!presence) {
		const single = schemas[0];
		const base =
			schemas.length === 1 && single !== undefined
				? single
				: intersectAll(schemas);
		return base.optional();
	}
	const parts = [present(presence), ...schemas.map((s) => s.optional())];
	const first = parts[0];
	if (parts.length === 1 && first !== undefined) return first;
	return intersectAll(parts).meta({"x-rule-required": presence});
}

function buildObject(
	parts: NodeContribution[],
	envelope: string,
	extra: Record<string, KeySpec[]> = {},
) {
	const keys = new Map<string, KeySpec[]>();
	const add = (k: string, s: KeySpec | KeySpec[]) =>
		keys.set(k, [...(keys.get(k) ?? []), ...(Array.isArray(s) ? s : [s])]);
	for (const p of parts) {
		for (const [k, s] of Object.entries(p.keys ?? {})) add(k, s);
	}
	for (const [k, s] of Object.entries(extra)) add(k, s);
	const shape = Object.fromEntries(
		[...keys].map(([k, specs]) => [k, keySchema(specs)]),
	);
	const extraPresence: Check[] = [];
	for (const [k, specs] of keys) {
		const rules = [
			...new Set(specs.flatMap((s) => (s.presence ? [s.presence] : []))),
		];
		for (const rule of rules.slice(1)) {
			extraPresence.push(
				check(
					rule,
					"required",
					{required: [k]},
					(v) => !isObject(v) || k in v,
				),
			);
		}
	}
	const closed = parts.map((p) => p.closed).find(Boolean);
	const spec = closed
		? {_: envelope, additionalProperties: closed}
		: {_: envelope};
	const obj = closed
		? z.strictObject(shape, on(spec))
		: z.looseObject(shape, on(spec));
	return withChecks(
		obj,
		[...parts.flatMap((p) => p.checks ?? []), ...extraPresence],
		tag(spec),
	);
}

export function canonicalOverlays(ids: readonly OverlayId[]): OverlayId[] {
	const set = new Set<OverlayId>(["geojson", ...ids]);
	return OVERLAY_ORDER.filter((id) => set.has(id));
}

export function profileKey(
	overlays: readonly OverlayId[],
	level: Level,
	options: ProfileOptions = {},
): string {
	const opts = [
		options.listIcons ? "listIcons" : "",
		options.app ? `app=${options.app.name}` : "",
	].filter(Boolean);
	return `${canonicalOverlays(overlays).join("+")}@${level}${opts.length ? `[${opts.join(",")}]` : ""}`;
}

export function composeProfile(req: ProfileRequest): Profile {
	const level = req.level ?? "error";
	const options = req.options ?? {};
	const ids: OverlayId[] = req.preserveOrder
		? [...new Set<OverlayId>(["geojson", ...req.overlays])]
		: canonicalOverlays(req.overlays);
	if (ids.includes("app-style") && !options.app) {
		throw new Error("overlay app-style needs an app profile (options.app)");
	}

	const ctx = {level, options};
	const contribs = ids.map((id) => OVERLAYS[id].contribute(ctx));

	const properties = buildObject(
		contribs.flatMap((c) => (c.properties ? [c.properties] : [])),
		G.featureProperties,
	).nullable();
	const feature = buildObject(
		contribs.flatMap((c) => (c.feature ? [c.feature] : [])),
		G.featureType,
		{
			properties: [{schema: properties, presence: G.featureProperties}],
		},
	);
	const features = withChecks(
		z.array(feature, on(G.collectionFeatures)),
		contribs.flatMap((c) => c.features?.checks ?? []),
		tag(G.collectionFeatures),
	);
	const root = buildObject(
		contribs.flatMap((c) => (c.root ? [c.root] : [])),
		G.collectionType,
		{
			features: [{schema: features, presence: G.collectionFeatures}],
		},
	);
	return {
		key: profileKey(ids, level, options),
		overlays: ids,
		level,
		options,
		schema: root,
	};
}

// --------------------------------------------------------------- detection

/** True when the overlay applies to `doc` in auto mode (Zod side). */
export function detects(
	id: OverlayId,
	doc: unknown,
	options: ProfileOptions = {},
): boolean {
	const t = OVERLAYS[id].triggers;
	if (t === "always") return true;
	const keys = t(options);
	if (!keys.length || !isObject(doc) || !Array.isArray(doc.features))
		return false;
	return doc.features.some(
		(f) =>
			isObject(f) &&
			isObject(f.properties) &&
			keys.some((k) => k in (f.properties as Record<string, unknown>)),
	);
}

/** JSON Schema twin of `detects`: valid ⇔ the overlay applies. */
export function detectJsonSchema(
	id: OverlayId,
	options: ProfileOptions = {},
): Record<string, unknown> {
	const t = OVERLAYS[id].triggers;
	const base = {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		title: `Applicability probe: ${OVERLAYS[id].title}`,
	};
	if (t === "always") return base;
	const keys = t(options);
	if (!keys.length) return {...base, not: {}};
	return {
		...base,
		type: "object",
		required: ["features"],
		properties: {
			features: {
				type: "array",
				contains: {
					type: "object",
					required: ["properties"],
					properties: {
						properties: {
							type: "object",
							anyOf: keys.map((k) => ({required: [k]})),
						},
					},
				},
			},
		},
	};
}

// ------------------------------------------------- declarative entry point

export interface MapsightGeoJsonSchemaOptions {
	core?: boolean;
	ui?: {
		common?: boolean;
		featureList?: boolean | {listIcons?: boolean};
		tagSwitcher?: boolean;
	};
	trafficStyle?: {runtimeIcons?: boolean};
	customProperties?: Record<string, AppPropertyDecl>;
	strict?: boolean;
}

/** Declarative convenience entry point for composing a Mapsight GeoJSON Zod schema. */
export function createMapsightGeoJsonSchema(
	o: MapsightGeoJsonSchemaOptions = {},
): z.ZodType {
	const overlays: OverlayId[] = [];
	if (o.core !== false) overlays.push("core");
	if (o.ui?.common) overlays.push("ui-common");
	if (o.ui?.featureList) overlays.push("feature-list");
	if (o.ui?.tagSwitcher) overlays.push("tag-switcher");
	if (o.trafficStyle?.runtimeIcons) overlays.push("traffic-style");
	if (o.customProperties) overlays.push("app-style");
	const listIcons =
		typeof o.ui?.featureList === "object" &&
		Boolean(o.ui.featureList.listIcons);
	return composeProfile({
		overlays,
		level: o.strict ? "strict" : "error",
		options: {
			listIcons,
			app: o.customProperties
				? {
						name: "custom",
						title: "Custom properties",
						properties: o.customProperties,
					}
				: undefined,
		},
	}).schema;
}
