// Layer 1 — RFC 7946 GeoJSON base. Permissive where the RFC is permissive
// (foreign members, null geometry/properties, numeric ids), strict where it
// says MUST (types, nesting, positions, closed rings).
import * as z from "zod";

import {
	type Check,
	check,
	isObject,
	on,
	semantic,
	tag,
	withChecks,
} from "../dsl.ts";
import type {BuildContext, OverlayDef, RuleDef} from "../types.ts";

export const R = {
	collectionType: "geojson.collection.type",
	collectionFeatures: "geojson.collection.features",
	bbox: "geojson.bbox",
	featureType: "geojson.feature.type",
	featureGeometry: "geojson.feature.geometry",
	featureProperties: "geojson.feature.properties",
	featureId: "geojson.feature.id",
	geometryType: "geojson.geometry.type",
	coordinates: "geojson.geometry.coordinates",
	gcGeometries: "geojson.geometrycollection.geometries",
	position: "geojson.position",
	range: "geojson.position.range",
	dimensions: "geojson.position.dimensions",
	lineMin: "geojson.linestring.min-positions",
	ringMin: "geojson.ring.min-positions",
	ringClosed: "geojson.ring.closed",
	ringWinding: "geojson.ring.winding",
} as const;

const RFC = "RFC 7946";
const rules: RuleDef[] = [
	{
		id: R.collectionType,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Root must be an object with type "FeatureCollection"',
		why: "FeatureCollection is the exchange format for Mapsight feature sources.",
		evidence: `${RFC} §3.3`,
	},
	{
		id: R.collectionFeatures,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: '"features" must be an array',
		why: 'A FeatureCollection has a member "features" whose value is a JSON array.',
		evidence: `${RFC} §3.3`,
	},
	{
		id: R.bbox,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: '"bbox" must be an array of 4 or 6 numbers',
		why: "Bounding boxes are 2*n numbers (n = 2 or 3 dimensions).",
		evidence: `${RFC} §5`,
	},
	{
		id: R.featureType,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Each feature must be an object with type "Feature"',
		why: 'Feature objects have a "type" member with the value "Feature".',
		evidence: `${RFC} §3.2`,
	},
	{
		id: R.featureGeometry,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Feature must have a "geometry" member that is an object or null',
		why: "The geometry member is mandatory (it may be null).",
		evidence: `${RFC} §3.2`,
	},
	{
		id: R.featureProperties,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Feature must have a "properties" member that is an object or null',
		why: "The properties member is mandatory (it may be null).",
		evidence: `${RFC} §3.2`,
	},
	{
		id: R.featureId,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Feature "id" must be a string or a number',
		why: "If a feature has an identifier it is either a JSON string or number.",
		evidence: `${RFC} §3.2`,
	},
	{
		id: R.geometryType,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Geometry "type" must be one of the seven RFC 7946 geometry types',
		why: "Point, MultiPoint, LineString, MultiLineString, Polygon, MultiPolygon, GeometryCollection.",
		evidence: `${RFC} §3.1`,
	},
	{
		id: R.coordinates,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'Geometry "coordinates" must be present and nested as the type requires',
		why: "Each geometry type has a fixed array nesting depth.",
		evidence: `${RFC} §3.1.2–3.1.7`,
	},
	{
		id: R.gcGeometries,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: 'GeometryCollection must have a "geometries" array of geometry objects',
		why: "Members are validated one level deep; deeper nesting is discouraged (core.geometry.no-collection).",
		evidence: `${RFC} §3.1.8`,
	},
	{
		id: R.position,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: "A position must be an array of at least two numbers",
		why: "Positions are [longitude, latitude, (elevation)].",
		evidence: `${RFC} §3.1.1`,
	},
	{
		id: R.range,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: "Longitude must be within ±180 and latitude within ±90 (WGS84 lon/lat order)",
		why: "Projected coordinates (UTM, Gauß-Krüger) or lat/lon swaps beyond ±90 are caught here.",
		evidence: `${RFC} §4`,
	},
	{
		id: R.dimensions,
		overlay: "geojson",
		severity: "warning",
		kind: "schema",
		title: "Positions should not have more than three elements",
		why: "Implementations SHOULD NOT extend positions beyond three elements.",
		evidence: `${RFC} §3.1.1`,
	},
	{
		id: R.lineMin,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: "A LineString needs two or more positions",
		why: "Applies to LineString and every MultiLineString part.",
		evidence: `${RFC} §3.1.4`,
	},
	{
		id: R.ringMin,
		overlay: "geojson",
		severity: "error",
		kind: "schema",
		title: "A linear ring needs four or more positions",
		why: "A closed ring has at least four positions.",
		evidence: `${RFC} §3.1.6`,
	},
	{
		id: R.ringClosed,
		overlay: "geojson",
		severity: "error",
		kind: "semantic",
		title: "A linear ring must be closed (first and last positions identical)",
		why: "Not expressible in standard JSON Schema — vocabulary keyword x-mapsight-closedRing.",
		evidence: `${RFC} §3.1.6`,
	},
	{
		id: R.ringWinding,
		overlay: "geojson",
		severity: "warning",
		kind: "semantic",
		title: "Rings should follow the right-hand rule (exterior counter-clockwise, holes clockwise)",
		why: "Parsers SHOULD NOT reject, so this is a warning — vocabulary keyword x-mapsight-ringWinding.",
		evidence: `${RFC} §3.1.6`,
	},
];

export const GEOMETRY_TYPES = [
	"Point",
	"MultiPoint",
	"LineString",
	"MultiLineString",
	"Polygon",
	"MultiPolygon",
	"GeometryCollection",
] as const;

// --- semantic helpers (Zod side; the Ajv/Python ones are written separately) --

function samePosition(a: unknown, b: unknown): boolean {
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
		return false;
	return a.every((v, i) => v === b[i]);
}

/** Shoelace sum over a ring; > 0 means clockwise in lon/lat axes. */
export function ringOrientation(ring: unknown): "cw" | "ccw" | null {
	if (!Array.isArray(ring) || ring.length < 4) return null;
	let sum = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const a: unknown = ring[i];
		const b: unknown = ring[i + 1];
		if (
			!Array.isArray(a) ||
			!Array.isArray(b) ||
			typeof a[0] !== "number" ||
			typeof a[1] !== "number" ||
			typeof b[0] !== "number" ||
			typeof b[1] !== "number"
		)
			return null;
		sum += (b[0] - a[0]) * (b[1] + a[1]);
	}
	if (sum === 0) return null;
	return sum > 0 ? "cw" : "ccw";
}

const closedRing = semantic("x-mapsight-closedRing", R.ringClosed, (ring) =>
	Array.isArray(ring) &&
	ring.length >= 2 &&
	!samePosition(ring[0], ring[ring.length - 1])
		? [{path: []}]
		: [],
);

const ringWinding = semantic(
	"x-mapsight-ringWinding",
	R.ringWinding,
	(polygon) => {
		if (!Array.isArray(polygon)) return [];
		const hits: Array<{path: (string | number)[]; detail?: string}> = [];
		polygon.forEach((ring, i) => {
			const o = ringOrientation(ring);
			const want = i === 0 ? "ccw" : "cw";
			if (o && o !== want)
				hits.push({
					path: [i],
					detail: `${i === 0 ? "exterior" : "hole"} ring is ${o === "cw" ? "clockwise" : "counter-clockwise"}`,
				});
		});
		return hits;
	},
);

const dimensions: Check = check(
	R.dimensions,
	"maxItems",
	{maxItems: 3},
	(v) => !Array.isArray(v) || v.length <= 3,
);

// --- schema builders ----------------------------------------------------------

let bboxCache: z.ZodType | undefined;
export function bboxSchema(): z.ZodType {
	return (bboxCache ??= makeBbox());
}
function makeBbox(): z.ZodType {
	const notFive = check(
		R.bbox,
		"not",
		{not: {minItems: 5, maxItems: 5}},
		(v) => !Array.isArray(v) || v.length !== 5,
	);
	return withChecks(
		z
			.array(z.number(on(R.bbox)).meta(tag(R.bbox)), on(R.bbox))
			.min(4, on(R.bbox))
			.max(6, on(R.bbox)),
		[notFive],
		{...tag(R.bbox), id: "BBox"},
	);
}

function geometrySchemas(ctx: BuildContext) {
	const strict = ctx.level === "strict";
	const coordSpec = {_: R.position, minimum: R.range, maximum: R.range};
	const lon = z
		.number(on(coordSpec))
		.min(-180, on(coordSpec))
		.max(180, on(coordSpec))
		.meta(tag(coordSpec));
	const lat = z
		.number(on(coordSpec))
		.min(-90, on(coordSpec))
		.max(90, on(coordSpec))
		.meta(tag(coordSpec));
	const rest = z.number(on(R.position)).meta(tag(R.position));
	const makePosition = (spec: {_: string; required?: string}, id?: string) =>
		withChecks(
			z.tuple([lon, lat], rest, on(spec)),
			strict ? [dimensions] : [],
			{...tag(spec), ...(id ? {id} : {})},
		);
	const position = makePosition({_: R.position}, "Position");
	// A Point's coordinates *are* a position; a missing member is a coordinates problem.
	const pointPosition = makePosition({
		_: R.position,
		required: R.coordinates,
	});

	const lineSpec = {_: R.coordinates, minItems: R.lineMin};
	const line = z
		.array(position, on(lineSpec))
		.min(2, on(lineSpec))
		.meta({...tag(lineSpec), id: "LineStringCoordinates"});
	const ringSpec = {_: R.coordinates, minItems: R.ringMin};
	const ring = withChecks(
		z.array(position, on(ringSpec)).min(4, on(ringSpec)),
		[closedRing],
		{...tag(ringSpec), id: "LinearRing"},
	);
	const polygon = withChecks(
		z.array(ring, on(R.coordinates)),
		strict ? [ringWinding] : [],
		{...tag(R.coordinates), id: "PolygonCoordinates"},
	);
	const multi = <T extends z.ZodType>(inner: T) =>
		z.array(inner, on(R.coordinates)).meta(tag(R.coordinates));

	const typeLiteral = <T extends string>(t: T) =>
		z.literal(t, on(R.geometryType)).meta(tag(R.geometryType));
	const geom = <T extends string>(t: T, coordinates: z.ZodType) =>
		z
			.looseObject(
				{
					type: typeLiteral(t),
					coordinates,
					bbox: bboxSchema().optional(),
				},
				on(R.featureGeometry),
			)
			.meta(tag(R.featureGeometry));

	const simple = [
		geom("Point", pointPosition),
		geom("MultiPoint", multi(position)),
		geom("LineString", line),
		geom("MultiLineString", multi(line)),
		geom("Polygon", polygon),
		geom("MultiPolygon", multi(polygon)),
	] as const;

	const unionSpec = {_: R.featureGeometry, enum: R.geometryType};
	const shallowCollection = z
		.looseObject(
			{
				type: typeLiteral("GeometryCollection"),
				geometries: z
					.array(z.unknown(), on(R.gcGeometries))
					.meta(tag(R.gcGeometries)),
				bbox: bboxSchema().optional(),
			},
			on(R.featureGeometry),
		)
		.meta(tag(R.featureGeometry));
	const memberSpec = {_: R.gcGeometries, enum: R.geometryType};
	const member = z
		.discriminatedUnion(
			"type",
			[...simple, shallowCollection],
			on(memberSpec),
		)
		.meta(tag(memberSpec));
	const collection = z
		.looseObject(
			{
				type: typeLiteral("GeometryCollection"),
				geometries: z
					.array(member, on(R.gcGeometries))
					.meta(tag(R.gcGeometries)),
				bbox: bboxSchema().optional(),
			},
			on(R.featureGeometry),
		)
		.meta(tag(R.featureGeometry));

	const geometry = z
		.discriminatedUnion("type", [...simple, collection], on(unionSpec))
		.meta(tag(unionSpec));
	return {geometry};
}

export const geojsonOverlay: OverlayDef = {
	id: "geojson",
	layer: 1,
	title: "GeoJSON base (RFC 7946)",
	summary:
		"FeatureCollection, Feature, the seven geometry types, positions, rings, bbox. Foreign members, null geometry and numeric ids stay legal here.",
	consumers: "every consumer",
	triggers: "always",
	rules: () => rules,
	contribute(ctx) {
		const {geometry} = geometrySchemas(ctx);
		return {
			root: {
				keys: {
					type: {
						schema: z
							.literal("FeatureCollection", on(R.collectionType))
							.meta(tag(R.collectionType)),
						presence: R.collectionType,
					},
					bbox: {schema: bboxSchema()},
				},
			},
			feature: {
				keys: {
					type: {
						schema: z
							.literal("Feature", on(R.featureType))
							.meta(tag(R.featureType)),
						presence: R.featureType,
					},
					id: {
						schema: z
							.union([z.string(), z.number()], on(R.featureId))
							.meta(tag(R.featureId)),
					},
					geometry: {
						schema: geometry.nullable().meta(
							tag({
								_: R.featureGeometry,
								enum: R.geometryType,
							}),
						),
						presence: R.featureGeometry,
					},
					bbox: {schema: bboxSchema()},
				},
			},
		};
	},
};

export {isObject};
