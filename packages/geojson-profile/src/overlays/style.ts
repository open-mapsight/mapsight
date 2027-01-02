// Layers 6–7 — traffic-style runtime icons and app/style-specific properties.
import * as z from "zod";

import icons from "../data/traffic-style-icons.json" with {type: "json"};
import {absent, asSchema, on, tag, whenString} from "../dsl.ts";
import type {
	AppProfile,
	AppPropertyDecl,
	OverlayDef,
	RuleDef,
} from "../types.ts";

const TS = "@mapsight/traffic-style ";

/**
 * `iconId[/background[/foreground[/border]]]` as parsed by `@mapsight/traffic-style`
 * `icon-id`: up to four "/" segments, each trimmed; colour slots are
 * empty or #rgb / #rrggbb (anything else is silently dropped at runtime).
 */
export const ICON_GRAMMAR =
	/^\s*[^/\s]+\s*(?:\/\s*(?:#(?:[0-9A-Fa-f]{3}){1,2})?\s*){0,3}$/;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Registered ids (meta.json) or a 1–2 character alphanumeric label. */
export const KNOWN_ICON = new RegExp(
	`^\\s*(?:${icons.ids.map(escapeRe).join("|")}|[0-9A-Za-z]{1,2})\\s*(?:/|$)`,
);
export const KNOWN_ICON_IDS: readonly string[] = icons.ids;

export const S = {
	iconType: "traffic-style.icon.type",
	iconGrammar: "traffic-style.icon.grammar",
	iconKnown: "traffic-style.icon.known",
	coverage: "traffic-style.coverage",
	stateReserved: "traffic-style.state.reserved",
} as const;

const tsRules: RuleDef[] = [
	{
		id: S.iconType,
		overlay: "traffic-style",
		severity: "error",
		kind: "schema",
		title: '"mapsightIconId" must be a string',
		why: "Non-string values render a placeholder icon.",
		evidence: `${TS}runtime/icon-style`,
	},
	{
		id: S.iconGrammar,
		overlay: "traffic-style",
		severity: "error",
		kind: "schema",
		title: "mapsightIconId must match iconId[/background[/foreground[/border]]]",
		why: "Non-blank icon id, at most four segments, colour slots empty or #rgb/#rrggbb. Extra segments and bad colours are silently dropped at runtime.",
		evidence: `${TS}icon/icon-id`,
	},
	{
		id: S.iconKnown,
		overlay: "traffic-style",
		severity: "warning",
		kind: "schema",
		title: "Icon id should be a registered traffic-style icon or a 1–2 character label",
		why: `Unknown pictograms silently fall back to "marker". ${icons.ids.length} ids from meta.json (aliases are search metadata, not resolved at runtime).`,
		evidence: `${TS}icon/icon-id; meta.json; pictograms/registry`,
	},
	{
		id: S.coverage,
		overlay: "traffic-style",
		severity: "warning",
		kind: "schema",
		title: "Every feature should have a mapsightIconId",
		why: "Features without one fall back to the default style while their neighbours get pictograms.",
		evidence: `${TS}meta.json defaultIcon "${icons.defaultIcon}"`,
	},
	{
		id: S.stateReserved,
		overlay: "traffic-style",
		severity: "warning",
		kind: "schema",
		title: '"state" is reserved for the selection state',
		why: "Core overwrites properties.state with the selection state; a truthy value also moves the feature to the overlay layer.",
		evidence: "@mapsight/core VectorFeatureSource; @mapsight/traffic-style",
	},
];

export const trafficStyleOverlay: OverlayDef = {
	id: "traffic-style",
	layer: 6,
	title: "Traffic style / runtime icons",
	summary: "mapsightIconId grammar and registry, reserved style selectors.",
	consumers: "traffic-style runtime icons and SCSS selectors",
	triggers: () => ["mapsightIconId"],
	rules: () => tsRules,
	contribute({level}) {
		const strict = level === "strict";
		const spec = {_: S.iconType, pattern: S.iconGrammar};
		const icon = z
			.string(on(spec))
			.regex(ICON_GRAMMAR, on(spec))
			.meta(tag(spec));
		return {
			properties: {
				keys: {
					mapsightIconId: strict
						? [
								{schema: icon},
								{presence: S.coverage},
								{
									schema: asSchema(
										whenString(S.iconKnown, KNOWN_ICON),
									),
								},
							]
						: {schema: icon},
					...(strict
						? {state: {schema: asSchema(absent(S.stateReserved))}}
						: {}),
				},
			},
		};
	},
};

// ------------------------------------------------------------------ app-style

export const A = {
	type: "app-style.property.type",
	required: "app-style.property.required",
} as const;

const appRules: RuleDef[] = [
	{
		id: A.type,
		overlay: "app-style",
		severity: "error",
		kind: "schema",
		title: "App/style property must have its declared type, enum value or pattern",
		why: "Compiled vector styles read these properties via attr(...); wrong types break selectors silently.",
		evidence:
			"@mapsight/vector-style-compiler attr(...); app profile declaration",
	},
	{
		id: A.required,
		overlay: "app-style",
		severity: "error",
		kind: "schema",
		title: "Required app/style property is missing",
		why: "Declared required by the app profile.",
		evidence: "app profile declaration",
	},
];

function appPropertySchema(decl: AppPropertyDecl): z.ZodType {
	const spec = {_: A.type};
	if (decl.enum?.length) {
		return z.literal(decl.enum, on(spec)).meta({
			...tag(spec),
			...(decl.description ? {description: decl.description} : {}),
		});
	}
	let s: z.ZodType;
	if (decl.type === "string") {
		let str = z.string(on(spec));
		if (decl.pattern) str = str.regex(new RegExp(decl.pattern), on(spec));
		s = str;
	} else if (decl.type === "number") s = z.number(on(spec));
	else s = z.boolean(on(spec));
	return s.meta({
		...tag(spec),
		...(decl.description ? {description: decl.description} : {}),
	});
}

export function appStyleOverlay(): OverlayDef {
	return {
		id: "app-style",
		layer: 7,
		title: "App / vector-style properties",
		summary:
			"Per-app properties referenced by compiled styles; declared in an app profile.",
		consumers: "compiled vector styles (attr(...)), app code",
		triggers: (o) => Object.keys(o.app?.properties ?? {}),
		rules: (o) => (o.app ? appRules : []),
		contribute({options}) {
			const app: AppProfile | undefined = options.app;
			if (!app) return {};
			const keys: Record<
				string,
				{schema?: z.ZodType; presence?: string}
			> = {};
			for (const [name, decl] of Object.entries(app.properties)) {
				keys[name] = {
					schema: appPropertySchema(decl),
					presence: decl.required ? A.required : undefined,
				};
			}
			return {properties: {keys}};
		},
	};
}
