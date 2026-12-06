// The Mapsight JSON Schema vocabulary for Ajv: the four keywords standard
// 2020-12 cannot express. Written against raw JSON values and deliberately
// separate from the Zod refinements in src/overlays/*.ts, so the agreement
// gates compare two independent implementations.
// (A third one, in Python, lives in scripts/py/validate_schema.py.)
import type {Ajv2020 as Ajv} from "ajv/dist/2020.js";

type AjvError = {
	instancePath: string;
	keyword: string;
	message: string;
	params: Record<string, unknown>;
	schemaPath?: string;
	parentSchema?: unknown;
};
type Cxt = {instancePath: string};

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
	typeof v === "number" && Number.isFinite(v);

function positionsEqual(a: unknown, b: unknown): boolean {
	if (!Array.isArray(a) || !Array.isArray(b)) return false;
	return JSON.stringify(a) === JSON.stringify(b);
}

function signedArea2(ring: unknown[]): number | null {
	// Twice the signed area (shoelace); > 0 = counter-clockwise in a lon/lat plane.
	let s = 0;
	for (let i = 0; i + 1 < ring.length; i++) {
		const p = ring[i];
		const q = ring[i + 1];
		if (
			!Array.isArray(p) ||
			!Array.isArray(q) ||
			!isNum(p[0]) ||
			!isNum(p[1]) ||
			!isNum(q[0]) ||
			!isNum(q[1])
		)
			return null;
		s += p[0] * q[1] - q[0] * p[1];
	}
	return s;
}

export const VOCABULARY: Record<string, {description: string; rule: string}> = {
	"x-mapsight-closedRing": {
		rule: "geojson.ring.closed",
		description:
			"On a linear ring: first and last positions are identical.",
	},
	"x-mapsight-ringWinding": {
		rule: "geojson.ring.winding",
		description:
			"On polygon coordinates: exterior ring counter-clockwise, holes clockwise (RFC 7946 §3.1.6).",
	},
	"x-mapsight-idMatch": {
		rule: "core.id.match",
		description:
			"On a feature: if both feature.id and properties.id exist they are identical in type and value.",
	},
	"x-mapsight-uniqueFeatureIds": {
		rule: "core.feature-id.unique",
		description:
			"On the features array: feature ids are unique after String() coercion (as OpenLayers keys them).",
	},
};

function keyword(
	ajv: Ajv,
	name: string,
	validate: (data: unknown, cxt: Cxt) => AjvError[],
): void {
	const fn = function (
		this: unknown,
		_schema: boolean,
		data: unknown,
		parentSchema: unknown,
		cxt: Cxt,
	) {
		// Custom-keyword errors don't get parentSchema from Ajv; add it so the
		// rule lookup (x-rule on the failing subschema) works like for built-ins.
		const errors = validate(data, cxt).map((e) => ({...e, parentSchema}));
		(fn as unknown as {errors: AjvError[]}).errors = errors;
		return errors.length === 0;
	};
	ajv.addKeyword({
		keyword: name,
		schemaType: "boolean",
		errors: true,
		validate: fn as never,
	});
}

export function addMapsightVocabulary(
	ajv: Ajv,
	annotationKeywords: Iterable<string>,
): void {
	for (const k of annotationKeywords) {
		if (!ajv.getKeyword(k)) ajv.addKeyword({keyword: k});
	}
	keyword(ajv, "x-mapsight-closedRing", (ring, cxt) => {
		if (!Array.isArray(ring) || ring.length < 2) return [];
		return positionsEqual(ring[0], ring[ring.length - 1])
			? []
			: [
					{
						instancePath: cxt.instancePath,
						keyword: "x-mapsight-closedRing",
						message: "ring is not closed",
						params: {},
					},
				];
	});
	keyword(ajv, "x-mapsight-ringWinding", (rings, cxt) => {
		if (!Array.isArray(rings)) return [];
		const out: AjvError[] = [];
		for (let i = 0; i < rings.length; i++) {
			const ring: unknown = rings[i];
			if (!Array.isArray(ring) || ring.length < 4) continue;
			const a = signedArea2(ring);
			if (a === null || a === 0) continue;
			const ccw = a > 0;
			if ((i === 0) !== ccw) {
				out.push({
					instancePath: `${cxt.instancePath}/${i}`,
					keyword: "x-mapsight-ringWinding",
					message:
						i === 0
							? "exterior ring is clockwise"
							: "hole is counter-clockwise",
					params: {ring: i},
				});
			}
		}
		return out;
	});
	keyword(ajv, "x-mapsight-idMatch", (feature, cxt) => {
		if (!isObj(feature) || !Object.hasOwn(feature, "id")) return [];
		const props = feature.properties;
		if (!isObj(props) || !Object.hasOwn(props, "id")) return [];
		const same =
			typeof feature.id === typeof props.id && feature.id === props.id;
		return same
			? []
			: [
					{
						instancePath: cxt.instancePath,
						keyword: "x-mapsight-idMatch",
						message: "feature.id differs from properties.id",
						params: {},
					},
				];
	});
	keyword(ajv, "x-mapsight-uniqueFeatureIds", (features, cxt) => {
		if (!Array.isArray(features)) return [];
		const first = Object.create(null) as Record<string, number>;
		const out: AjvError[] = [];
		features.forEach((f, i) => {
			if (!isObj(f)) return;
			const id = f.id;
			if (typeof id !== "string" && typeof id !== "number") return;
			const k = String(id);
			if (k in first) {
				const firstIdx = first[k];
				out.push({
					instancePath: `${cxt.instancePath}/${i}/id`,
					keyword: "x-mapsight-uniqueFeatureIds",
					message: `duplicate id (first used by feature ${String(firstIdx)})`,
					params: {first: firstIdx},
				});
			} else {
				first[k] = i;
			}
		});
		return out;
	});
}
