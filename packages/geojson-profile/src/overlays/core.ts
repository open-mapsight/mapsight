// Layer 2 — Mapsight core profile: what the store, selection and vector-tile
// interactions need on top of RFC 7946.
import {
	absent,
	asSchema as asCheckSchema,
	check,
	isObject,
	notType,
	semantic,
	whenString,
} from "../dsl.ts";
import type {OverlayDef, RuleDef} from "../types.ts";

export const R = {
	featureIdPresent: "core.feature-id.present",
	propertiesIdPresent: "core.properties-id.present",
	idString: "core.id.string",
	idNonEmpty: "core.id.non-empty",
	idMatch: "core.id.match",
	idUnique: "core.feature-id.unique",
	geometryPresent: "core.geometry.present",
	noCollection: "core.geometry.no-collection",
	crsAbsent: "core.crs.absent",
	collectionForeign: "core.collection.foreign-members",
	featureForeign: "core.feature.foreign-members",
} as const;

const rules: RuleDef[] = [
	{
		id: R.featureIdPresent,
		overlay: "core",
		severity: "error",
		kind: "schema",
		title: 'Every feature needs a top-level "id"',
		why: "The store keys features by feature.id; list items without a truthy id cannot be selected.",
		evidence:
			"@mapsight/core feature-sources/controller; @mapsight/ui feature-list-item/head",
	},
	{
		id: R.propertiesIdPresent,
		overlay: "core",
		severity: "error",
		kind: "schema",
		title: 'Every feature needs a properties object with "id"',
		why: "Vector-tile clicks read properties.id; cluster selection state needs it.",
		evidence:
			"@mapsight/core WithFeatureInteractions; FeatureClusterManager",
	},
	{
		id: R.idString,
		overlay: "core",
		severity: "error",
		kind: "schema",
		title: "feature.id and properties.id must be strings",
		why: "OpenLayers ids are String()-ed, while the store looks them up with strict includes(); cluster selection only works for string properties.id.",
		evidence:
			"@mapsight/core helpers/ol; feature-sources/selectors; FeatureClusterManager",
	},
	{
		id: R.idNonEmpty,
		overlay: "core",
		severity: "error",
		kind: "schema",
		title: "Ids must contain a non-whitespace character",
		why: "Empty ids are falsy: the feature list refuses to select them.",
		evidence: "@mapsight/ui feature-list-item/head",
	},
	{
		id: R.idMatch,
		overlay: "core",
		severity: "error",
		kind: "semantic",
		title: "feature.id and properties.id must be identical (same type and value)",
		why: "Store/list use feature.id while vector tiles use properties.id: a mismatch selects different features per layer type.",
		evidence:
			"@mapsight/core feature-sources/controller; WithFeatureInteractions",
	},
	{
		id: R.idUnique,
		overlay: "core",
		severity: "error",
		kind: "semantic",
		title: "feature.id must be unique within the collection",
		why: 'The store keeps the first feature per id (featuresById[id] ??= feature); OpenLayers String()-coerces ids, so "5" and 5 collide.',
		evidence: "@mapsight/core feature-sources/controller; helpers/ol",
	},
	{
		id: R.geometryPresent,
		overlay: "core",
		severity: "warning",
		kind: "schema",
		title: "Features should have a geometry (not null)",
		why: "A feature without geometry can be listed but never drawn or clicked on the map.",
		evidence: "RFC 7946 §3.2 allows null; Mapsight renders geometries",
	},
	{
		id: R.noCollection,
		overlay: "core",
		severity: "warning",
		kind: "schema",
		title: "Avoid GeometryCollection",
		why: "RFC 7946 asks to avoid it for interoperability; Mapsight styles target simple geometry types.",
		evidence: "RFC 7946 §3.1.8",
	},
	{
		id: R.crsAbsent,
		overlay: "core",
		severity: "warning",
		kind: "schema",
		title: 'No "crs" member (RFC 7946 removed it)',
		why: "Public exchange data must be WGS84; a crs member suggests a pre-RFC 7946 exporter.",
		evidence: "RFC 7946 §4, appendix B.1",
	},
	{
		id: R.collectionForeign,
		overlay: "core",
		severity: "warning",
		kind: "schema",
		title: "No foreign members on the FeatureCollection",
		why: "Only type, features, bbox are part of the exchange contract; metadata belongs elsewhere.",
		evidence: "Mapsight GeoJSON profile",
	},
	{
		id: R.featureForeign,
		overlay: "core",
		severity: "warning",
		kind: "schema",
		title: "No foreign members on features — extension fields live under properties",
		why: "Mapsight only reads feature.properties; top-level extras are silently dropped.",
		evidence: "Mapsight GeoJSON profile",
	},
];

/** Same coercion OpenLayers applies (`String(id)`). */
function idKey(id: unknown): string | null {
	return typeof id === "string"
		? id
		: typeof id === "number"
			? String(id)
			: null;
}

const idUnique = semantic(
	"x-mapsight-uniqueFeatureIds",
	R.idUnique,
	(features) => {
		if (!Array.isArray(features)) return [];
		const seen = new Map<string, number>();
		const hits: Array<{path: (string | number)[]; detail?: string}> = [];
		features.forEach((f, i) => {
			if (!isObject(f)) return;
			const key = idKey(f.id);
			if (key === null) return;
			const first = seen.get(key);
			if (first === undefined) seen.set(key, i);
			else
				hits.push({
					path: [i, "id"],
					detail: `id ${JSON.stringify(key)} already used by feature ${first}`,
				});
		});
		return hits;
	},
);

const idMatch = semantic("x-mapsight-idMatch", R.idMatch, (feature) => {
	if (!isObject(feature) || !isObject(feature.properties)) return [];
	if (!("id" in feature) || !("id" in feature.properties)) return [];
	const a = feature.id;
	const b = feature.properties.id;
	return a === b
		? []
		: [{path: [], detail: `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`}];
});

const NON_BLANK = /\S/;

export const coreOverlay: OverlayDef = {
	id: "core",
	layer: 2,
	title: "Mapsight core profile",
	summary:
		"feature.id + properties.id (strings, identical, unique), drawable geometries, RFC 7946 hygiene.",
	consumers: "store, selection, feature list keys, vector-tile interactions",
	triggers: "always",
	rules: () => rules,
	contribute({level}) {
		const strict = level === "strict";
		const idChecks = [
			notType(R.idString, "number"),
			whenString(R.idNonEmpty, NON_BLANK),
		];
		return {
			root: strict
				? {
						keys: {
							crs: {schema: asCheckSchema(absent(R.crsAbsent))},
						},
						closed: R.collectionForeign,
					}
				: {},
			features: {checks: [idUnique]},
			feature: {
				keys: {
					id: [
						{presence: R.featureIdPresent},
						...idChecks.map((c) => ({schema: asCheckSchema(c)})),
					],
					properties: {
						schema: asCheckSchema(
							notType(R.propertiesIdPresent, "null"),
						),
					},
					...(strict
						? {
								geometry: [
									{
										schema: asCheckSchema(
											notType(R.geometryPresent, "null"),
										),
									},
									{
										schema: asCheckSchema(
											check(
												R.noCollection,
												"not",
												{
													not: {
														type: "object",
														required: ["type"],
														properties: {
															type: {
																const: "GeometryCollection",
															},
														},
													},
												},
												(v) =>
													!(
														isObject(v) &&
														v.type ===
															"GeometryCollection"
													),
											),
										),
									},
								],
							}
						: {}),
				},
				checks: [idMatch],
				closed: strict ? R.featureForeign : undefined,
			},
			properties: {
				keys: {
					id: [
						{presence: R.propertiesIdPresent},
						...idChecks.map((c) => ({schema: asCheckSchema(c)})),
					],
				},
			},
		};
	},
};
