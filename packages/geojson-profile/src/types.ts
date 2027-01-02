import type * as z from "zod";

import type {Check} from "./dsl.ts";

export const OVERLAY_ORDER = [
	"geojson",
	"core",
	"ui-common",
	"feature-list",
	"tag-switcher",
	"traffic-style",
	"app-style",
] as const;
export type OverlayId = (typeof OVERLAY_ORDER)[number];

export type Severity = "error" | "warning";
/** error = the contract (PASS/FAIL); strict = contract + warnings (data-provider strict mode). */
export type Level = "error" | "strict";

export interface RuleDef {
	id: string;
	overlay: OverlayId;
	severity: Severity;
	/** schema = standard JSON Schema 2020-12 keywords; semantic = `x-mapsight-*` vocabulary keyword. */
	kind: "schema" | "semantic";
	title: string;
	why: string;
	/** Where the behaviour is defined (@mapsight packages, RFC 7946). */
	evidence?: string;
}

/** Declarative app/style property (also loadable from JSON for the CLI). */
export interface AppPropertyDecl {
	type: "string" | "number" | "boolean";
	enum?: Array<string | number>;
	pattern?: string;
	required?: boolean;
	description?: string;
}
export interface AppProfile {
	name: string;
	title: string;
	description?: string;
	properties: Record<string, AppPropertyDecl>;
}

export interface ProfileOptions {
	/** Feature list renders icons: every feature needs `mapsightIconId`. */
	listIcons?: boolean;
	/** App/style overlay declaration; the app-style overlay is unavailable without it. */
	app?: AppProfile;
}

export interface BuildContext {
	level: Level;
	options: ProfileOptions;
}

/** One overlay's view on a member: a schema (applied when present) and/or a presence rule. */
export interface KeySpec {
	schema?: z.ZodType;
	presence?: string;
}

export interface NodeContribution {
	keys?: Record<string, KeySpec | KeySpec[]>;
	checks?: Check[];
	/** Rule id that closes the object (`additionalProperties: false`). */
	closed?: string;
}

export interface Contribution {
	root?: NodeContribution;
	/** Checks on the `features` array (e.g. id uniqueness). */
	features?: {checks?: Check[]};
	feature?: NodeContribution;
	properties?: NodeContribution;
}

export interface OverlayDef {
	id: OverlayId;
	layer: number;
	title: string;
	summary: string;
	consumers: string;
	/** Property names whose presence makes the overlay applicable in auto mode. */
	triggers: "always" | ((options: ProfileOptions) => string[]);
	rules: (options: ProfileOptions) => RuleDef[];
	contribute: (ctx: BuildContext) => Contribution;
}

export type Status = "PASS" | "WARN" | "FAIL" | "N/A";

export interface Finding {
	rule: string;
	severity: Severity;
	/** Index in `features`, or null for collection-level findings. */
	feature: number | null;
	/** JSON pointer of the offending value. */
	path: string;
	message: string;
}
