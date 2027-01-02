// Layers 3–5 — UI capability overlays: common display fields, feature list /
// search / details, tag switcher.
import * as z from "zod";

import {
	absent,
	asSchema,
	check,
	isObject,
	notType,
	on,
	tag,
	whenString,
	whenStringLacks,
} from "../dsl.ts";
import type {OverlayDef, RuleDef} from "../types.ts";

const UI = "@mapsight/ui ";
const CORE = "@mapsight/core ";

/** Root-relative path or absolute http(s) URL; rejects javascript:, data:, protocol-relative. */
export const SAFE_URL = /^(?:https?:\/\/\S+|\/(?!\/)\S*)$/;
/** Markup in a raw-HTML field: a tag start, end tag, comment or doctype. */
export const MARKUP = /<[A-Za-z!/]/;
const NON_BLANK = /\S/;

// ---------------------------------------------------------------- ui-common

export const U = {
	nameType: "ui.name.type",
	namePresent: "ui.name.present",
	titleType: "ui.title.type",
	descriptionType: "ui.description.type",
	tooltipType: "ui.tooltip.type",
	permanentLink: "ui.permanentLink.url",
	htmlTrusted: "ui.html.trusted",
} as const;

const uiRules: RuleDef[] = [
	{
		id: U.nameType,
		overlay: "ui-common",
		severity: "error",
		kind: "schema",
		title: '"name" must be a string',
		why: "Selection header, search results and tooltip fallback render name as text.",
		evidence: `${UI}feature-selection-info/header; search/result-entry`,
	},
	{
		id: U.namePresent,
		overlay: "ui-common",
		severity: "warning",
		kind: "schema",
		title: 'Features should have a non-blank "name"',
		why: "name is the primary label: list rows use listName || name, headers and search use name only.",
		evidence: `${UI}feature-list-item`,
	},
	{
		id: U.titleType,
		overlay: "ui-common",
		severity: "error",
		kind: "schema",
		title: '"title" must be a string',
		why: "traffic-style draws title as map text (attr(title)); page meta uses name ?? title.",
		evidence:
			"@mapsight/traffic-style features/_base.scss; @mapsight/ui build-place-page-meta",
	},
	{
		id: U.descriptionType,
		overlay: "ui-common",
		severity: "error",
		kind: "schema",
		title: '"description" must be a string',
		why: "Shown in the details panel when there is no detailsUrl.",
		evidence: `${UI}feature-details-content-inner`,
	},
	{
		id: U.tooltipType,
		overlay: "ui-common",
		severity: "error",
		kind: "schema",
		title: '"tooltip" must be a string',
		why: "Map tooltip content; falls back to name.",
		evidence: `${UI}map-synced-interlay/tooltip`,
	},
	{
		id: U.permanentLink,
		overlay: "ui-common",
		severity: "error",
		kind: "schema",
		title: '"permanentLink" must be an http(s) URL or a root-relative path',
		why: "The list head puts it into <a href> without a protocol check — javascript: would be script injection.",
		evidence: `${UI}feature-list-item/head`,
	},
	{
		id: U.htmlTrusted,
		overlay: "ui-common",
		severity: "warning",
		kind: "schema",
		title: "Markup in raw-HTML fields (description, tooltip) — trusted sources only",
		why: "description and tooltip are injected as raw HTML. Acceptable for trusted CMS content, must be sanitised for external providers.",
		evidence: `${UI}feature-details-content-inner; map-synced-interlay/tooltip`,
	},
];

const str = (rule: string) => z.string(on(rule)).meta(tag(rule));

export const uiCommonOverlay: OverlayDef = {
	id: "ui-common",
	layer: 3,
	title: "UI common",
	summary:
		"name, title, description, tooltip, permanentLink: labels, details and safe links.",
	consumers: "selection header, details panel, tooltips, search, map labels",
	triggers: () => [
		"name",
		"title",
		"description",
		"tooltip",
		"permanentLink",
	],
	rules: () => uiRules,
	contribute({level}) {
		const strict = level === "strict";
		const html = whenStringLacks(U.htmlTrusted, MARKUP);
		const linkSpec = {_: U.permanentLink};
		return {
			properties: {
				keys: {
					name: strict
						? [
								{schema: str(U.nameType)},
								{
									presence: U.namePresent,
									schema: asSchema(
										whenString(U.namePresent, NON_BLANK),
									),
								},
							]
						: {schema: str(U.nameType)},
					title: {schema: str(U.titleType)},
					description: strict
						? [
								{schema: str(U.descriptionType)},
								{schema: asSchema(html)},
							]
						: {schema: str(U.descriptionType)},
					tooltip: strict
						? [
								{schema: str(U.tooltipType)},
								{schema: asSchema(html)},
							]
						: {schema: str(U.tooltipType)},
					permanentLink: {
						schema: z
							.string(on(linkSpec))
							.regex(SAFE_URL, on(linkSpec))
							.meta(tag(linkSpec)),
					},
				},
			},
		};
	},
};

// ------------------------------------------------------------- feature-list

export const F = {
	groupType: "feature-list.group.type",
	listNameType: "feature-list.listName.type",
	listInformationType: "feature-list.listInformation.type",
	htmlTrusted: "feature-list.html.trusted",
	detailsUrl: "feature-list.detailsUrl.url",
	detailsHttps: "feature-list.detailsUrl.https",
	suggestType: "feature-list.isIncompleteSuggest.type",
	suggestName: "feature-list.isIncompleteSuggest.name",
	overrideType: "feature-list.overrideListHtml.type",
	overrideDeprecated: "feature-list.overrideListHtml.deprecated",
	label: "feature-list.label",
	iconPresent: "feature-list.icon.present",
} as const;

const flRules = (listIcons: boolean): RuleDef[] => [
	{
		id: F.groupType,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"group" must be a string (or null for the default group)',
		why: "Grouping key for the list and search results; falsy means default group.",
		evidence: `${UI}useFeatureListItemGroups; search/result`,
	},
	{
		id: F.listNameType,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"listName" must be a string',
		why: "List row title (listName || name).",
		evidence: `${UI}feature-list-item`,
	},
	{
		id: F.listInformationType,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"listInformation" must be a string or null',
		why: "Rendered only when it is a string; null is tolerated.",
		evidence: `${UI}feature-list-item/info-html`,
	},
	{
		id: F.htmlTrusted,
		overlay: "feature-list",
		severity: "warning",
		kind: "schema",
		title: "Markup in listInformation — trusted sources only",
		why: "listInformation is injected into the list as raw HTML.",
		evidence: `${UI}feature-list-item/info-html`,
	},
	{
		id: F.detailsUrl,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"detailsUrl" must be an http(s) URL or a root-relative path',
		why: "The URL is fetched and its HTML injected into the details panel.",
		evidence: `${UI}feature-details-content-inner; feature-selection-details-url`,
	},
	{
		id: F.detailsHttps,
		overlay: "feature-list",
		severity: "warning",
		kind: "schema",
		title: "Absolute detailsUrl should use https",
		why: "Fetched HTML is injected as-is; http is mixed content on an https page and open to tampering.",
		evidence: `${UI}feature-details-content-inner`,
	},
	{
		id: F.suggestType,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"isIncompleteSuggest" must be a boolean',
		why: "Search compares it with === true.",
		evidence: `${UI}search/result-entry`,
	},
	{
		id: F.suggestName,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: 'isIncompleteSuggest: true requires a string "name"',
		why: "The search entry calls name.trim() for incomplete suggestions.",
		evidence: `${UI}search/result-entry`,
	},
	{
		id: F.overrideType,
		overlay: "feature-list",
		severity: "error",
		kind: "schema",
		title: '"overrideListHtml" must be a string',
		why: "Replaces the whole list row when it is a non-empty string.",
		evidence: `${UI}legacy-override-list-html`,
	},
	{
		id: F.overrideDeprecated,
		overlay: "feature-list",
		severity: "warning",
		kind: "schema",
		title: "overrideListHtml is deprecated raw HTML — avoid for external providers",
		why: "Deprecated by @mapsight/ui; injected as raw HTML.",
		evidence: `${UI}legacy-override-list-html`,
	},
	{
		id: F.label,
		overlay: "feature-list",
		severity: "warning",
		kind: "schema",
		title: "List rows need a label: non-blank listName or name",
		why: "The row title is listName || name; without both the row is empty.",
		evidence: `${UI}feature-list-item`,
	},
	...(listIcons
		? [
				{
					id: F.iconPresent,
					overlay: "feature-list" as const,
					severity: "error" as const,
					kind: "schema" as const,
					title: 'List icons enabled: every feature needs "mapsightIconId"',
					why: "Option listIcons: the feature list renders a runtime icon per row.",
					evidence: `${UI}feature-list-item`,
				},
			]
		: []),
];

export const featureListOverlay: OverlayDef = {
	id: "feature-list",
	layer: 4,
	title: "Feature list / search / details",
	summary:
		"group, listName, listInformation, detailsUrl, isIncompleteSuggest, overrideListHtml (+ mapsightIconId with list icons).",
	consumers: "feature list, search results, details plugins",
	triggers: () => [
		"group",
		"listName",
		"listInformation",
		"detailsUrl",
		"overrideListHtml",
		"isIncompleteSuggest",
	],
	rules: (o) => flRules(Boolean(o.listIcons)),
	contribute({level, options}) {
		const strict = level === "strict";
		const urlSpec = {_: F.detailsUrl};
		const suggestName = check(
			F.suggestName,
			"then",
			{
				if: {
					required: ["isIncompleteSuggest"],
					properties: {isIncompleteSuggest: {const: true}},
				},
				then: {
					required: ["name"],
					properties: {name: {type: "string"}},
				},
			},
			(v) =>
				!isObject(v) ||
				v.isIncompleteSuggest !== true ||
				typeof v.name === "string",
		);
		const blank = (s: unknown) =>
			typeof s === "string" && NON_BLANK.test(s);
		const label = check(
			F.label,
			"anyOf",
			{
				anyOf: ["listName", "name"].map((k) => ({
					required: [k],
					properties: {
						[k]: {type: "string", pattern: NON_BLANK.source},
					},
				})),
			},
			(v) => !isObject(v) || blank(v.listName) || blank(v.name),
		);
		return {
			properties: {
				keys: {
					group: {
						schema: z
							.string(on(F.groupType))
							.nullable()
							.meta(tag(F.groupType)),
					},
					listName: {
						schema: z
							.string(on(F.listNameType))
							.meta(tag(F.listNameType)),
					},
					listInformation: [
						{
							schema: z
								.string(on(F.listInformationType))
								.nullable()
								.meta(tag(F.listInformationType)),
						},
						...(strict
							? [
									{
										schema: asSchema(
											whenStringLacks(
												F.htmlTrusted,
												MARKUP,
											),
										),
									},
								]
							: []),
					],
					detailsUrl: [
						{
							schema: z
								.string(on(urlSpec))
								.regex(SAFE_URL, on(urlSpec))
								.meta(tag(urlSpec)),
						},
						...(strict
							? [
									{
										schema: asSchema(
											whenString(
												F.detailsHttps,
												/^(?![Hh][Tt][Tt][Pp]:)/,
											),
										),
									},
								]
							: []),
					],
					isIncompleteSuggest: {
						schema: z
							.boolean(on(F.suggestType))
							.meta(tag(F.suggestType)),
					},
					overrideListHtml: [
						{
							schema: z
								.string(on(F.overrideType))
								.meta(tag(F.overrideType)),
						},
						...(strict
							? [{schema: asSchema(absent(F.overrideDeprecated))}]
							: []),
					],
					...(options.listIcons
						? {mapsightIconId: {presence: F.iconPresent}}
						: {}),
				},
				checks: strict ? [suggestName, label] : [suggestName],
			},
		};
	},
};

// ------------------------------------------------------------- tag-switcher

export const T = {
	tagGroupsType: "tag-switcher.tagGroups.type",
	groupShape: "tag-switcher.group.shape",
	tagString: "tag-switcher.tags.string",
	andJunction: "tag-switcher.andJunction.type",
	coverage: "tag-switcher.coverage",
} as const;

const tsRules: RuleDef[] = [
	{
		id: T.tagGroupsType,
		overlay: "tag-switcher",
		severity: "error",
		kind: "schema",
		title: '"tagGroups" must be an object mapping group names to groups',
		why: "The switcher runs Object.entries(tagGroups); arrays and strings produce garbage groups.",
		evidence: `${CORE}feature-sources/selectors`,
	},
	{
		id: T.groupShape,
		overlay: "tag-switcher",
		severity: "error",
		kind: "schema",
		title: 'Each tag group must be an object with a "tags" array',
		why: "A null group or a missing tags array throws a TypeError in the switcher counts and the filter.",
		evidence: `${CORE}feature-sources/selectors; ${UI}filters/tag-filter`,
	},
	{
		id: T.tagString,
		overlay: "tag-switcher",
		severity: "error",
		kind: "schema",
		title: "Tags must be strings",
		why: "Non-string tags show up in the switcher but never match (strict indexOf against string keys).",
		evidence: `${UI}filters/tag-filter; createTagSwitcherEntry`,
	},
	{
		id: T.andJunction,
		overlay: "tag-switcher",
		severity: "error",
		kind: "schema",
		title: '"andJunction" must be a boolean',
		why: 'Only andJunction === true switches a group to AND; "true" silently means OR.',
		evidence: `${UI}filters/tag-filter`,
	},
	{
		id: T.coverage,
		overlay: "tag-switcher",
		severity: "warning",
		kind: "schema",
		title: "Every feature should carry a tagGroups object",
		why: "Features with missing or null tagGroups disappear as soon as any tag filter is active.",
		evidence: `${UI}filters/tag-filter`,
	},
];

export const tagSwitcherOverlay: OverlayDef = {
	id: "tag-switcher",
	layer: 5,
	title: "Tag switcher",
	summary:
		"tagGroups: { [group]: { tags: string[], andJunction?: boolean } }. Empty tags arrays are legal (they order groups).",
	consumers: "tag switcher counts (core selectors), tag filter (ui)",
	triggers: () => ["tagGroups"],
	rules: () => tsRules,
	contribute({level}) {
		const group = z
			.looseObject(
				{
					tags: z
						.array(
							z.string(on(T.tagString)).meta(tag(T.tagString)),
							on(T.groupShape),
						)
						.meta(tag(T.groupShape)),
					andJunction: z
						.boolean(on(T.andJunction))
						.meta(tag(T.andJunction))
						.optional(),
				},
				on(T.groupShape),
			)
			.meta(tag(T.groupShape));
		const tagGroups = z
			.record(z.string(), group, on(T.tagGroupsType))
			.nullable()
			.meta(tag(T.tagGroupsType));
		return {
			properties: {
				keys: {
					tagGroups:
						level === "strict"
							? [
									{schema: tagGroups},
									{
										presence: T.coverage,
										schema: asSchema(notNull(T.coverage)),
									},
								]
							: {schema: tagGroups},
				},
			},
		};
	},
};

function notNull(rule: string) {
	return notType(rule, "null");
}
