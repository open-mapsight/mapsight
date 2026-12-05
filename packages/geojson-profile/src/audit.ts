// Corpus audit: classify every file with Zod and Ajv, census the ids,
// simulate id policies, and inventory the properties.
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
	type Classification,
	classify,
	compareClassifications,
} from "./classify.ts";
import {isObject} from "./dsl.ts";
import {type IdCensus, idCensus, normalizeIds, sumCensus} from "./id-audit.ts";
import {OVERLAYS, ruleById} from "./overlays/index.ts";
import {
	type AppProfile,
	type Finding,
	OVERLAY_ORDER,
	type OverlayId,
	type Status,
} from "./types.ts";
import {ajvBackend, findingKeys, zodBackend} from "./validate.ts";

export interface FileAudit {
	name: string;
	bytes: number;
	sha256: string;
	features: number;
	geometryTypes: Record<string, number>;
	bbox: [number, number, number, number] | null;
	bounds: "wgs84" | "out-of-range" | "none";
	positions: number;
	ids: IdCensus;
	overlays: Record<
		OverlayId,
		{
			status: Status;
			ajv: Status;
			agree: boolean;
			rules: Record<string, number>;
		}
	>;
	composed: {
		status: Status;
		ajv: Status;
		agree: boolean;
		overlays: OverlayId[];
		rules: Record<string, number>;
	};
	agreement: {zodAjv: boolean; mismatches: number};
}

function geometryStats(doc: unknown) {
	const types: Record<string, number> = {};
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	let positions = 0;
	const walk = (c: unknown): void => {
		if (!Array.isArray(c)) return;
		if (typeof c[0] === "number" && typeof c[1] === "number") {
			positions++;
			minX = Math.min(minX, c[0]);
			maxX = Math.max(maxX, c[0]);
			minY = Math.min(minY, c[1]);
			maxY = Math.max(maxY, c[1]);
		} else {
			c.forEach(walk);
		}
	};
	const geom = (g: unknown): void => {
		if (!isObject(g)) return;
		const t = String(g.type);
		types[t] = (types[t] ?? 0) + 1;
		if (Array.isArray(g.geometries)) g.geometries.forEach(geom);
		walk(g.coordinates);
	};
	const features =
		isObject(doc) && Array.isArray(doc.features) ? doc.features : [];
	for (const f of features) if (isObject(f)) geom(f.geometry);
	const bbox = positions
		? ([minX, minY, maxX, maxY] as [number, number, number, number])
		: null;
	const inside = (b: readonly [number, number, number, number]) =>
		bbox !== null &&
		bbox[0] >= b[0] &&
		bbox[1] >= b[1] &&
		bbox[2] <= b[2] &&
		bbox[3] <= b[3];
	const bounds: FileAudit["bounds"] = !bbox
		? "none"
		: inside([-180, -90, 180, 90])
			? "wgs84"
			: "out-of-range";
	return {types, bbox, bounds, positions, features: features.length};
}

function ruleCounts(list: Finding[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const f of list) out[f.rule] = (out[f.rule] ?? 0) + 1;
	return Object.fromEntries(
		Object.entries(out).sort(([a], [b]) => a.localeCompare(b)),
	);
}

// ------------------------------------------------------------- id policies

export const ID_POLICIES = [
	{
		id: "A",
		title: "Required + identical (strict ===), no normaliser",
		note: "Core overlay contract: both ids required, strings, strictly identical.",
	},
	{
		id: "B",
		title: "A + importer normaliser (copy the missing id)",
		note: "Before validation an importer copies feature.id → properties.id (or back) when one side is missing.",
	},
	{
		id: "B2",
		title: "B + normaliser overwrites a mismatching properties.id with feature.id",
		note: "Lossy for the old properties.id unless the importer keeps it elsewhere.",
	},
	{
		id: "C",
		title: "Required + loose match (String(a) === String(b))",
		note: 'Tolerates 1 vs "1".',
	},
	{
		id: "D",
		title: "Both required, no match rule",
		note: "Drops core.id.match.",
	},
	{
		id: "E",
		title: "Only feature.id required",
		note: "Drops core.properties-id.present and core.id.match.",
	},
] as const;
export type PolicyId = (typeof ID_POLICIES)[number]["id"];

function coreErrors(doc: unknown): Finding[] {
	return zodBackend
		.validate({overlays: ["core"], level: "error"}, doc)
		.filter((f) => ruleById(f.rule)?.overlay === "core");
}

export function policyOutcome(
	doc: unknown,
): Record<PolicyId, {pass: boolean; findings: number; rules: string[]}> {
	const base = coreErrors(doc);
	const features =
		isObject(doc) && Array.isArray(doc.features) ? doc.features : [];
	const looseEqual = (i: number | null) => {
		const f: unknown = i === null ? undefined : features[i];
		return (
			isObject(f) &&
			isObject(f.properties) &&
			String(f.id) === String(f.properties.id)
		);
	};
	const out = {} as Record<
		PolicyId,
		{pass: boolean; findings: number; rules: string[]}
	>;
	const put = (id: PolicyId, list: Finding[]) => {
		out[id] = {
			pass: list.length === 0,
			findings: list.length,
			rules: [...new Set(list.map((f) => f.rule))].sort(),
		};
	};
	put("A", base);
	put("B", coreErrors(normalizeIds(doc, "copy-missing").doc));
	put("B2", coreErrors(normalizeIds(doc, "feature-wins").doc));
	put(
		"C",
		base.filter(
			(f) => !(f.rule === "core.id.match" && looseEqual(f.feature)),
		),
	);
	put(
		"D",
		base.filter((f) => f.rule !== "core.id.match"),
	);
	put(
		"E",
		base.filter(
			(f) =>
				f.rule !== "core.id.match" &&
				f.rule !== "core.properties-id.present",
		),
	);
	return out;
}

// ---------------------------------------------------- property inventory

export function consumedProperties(app?: AppProfile): Map<string, OverlayId> {
	const m = new Map<string, OverlayId>([
		["id", "core"],
		...(
			[
				"name",
				"title",
				"description",
				"tooltip",
				"permanentLink",
			] as const
		).map((k) => [k, "ui-common"] as [string, OverlayId]),
		...(
			[
				"group",
				"listName",
				"listInformation",
				"detailsUrl",
				"overrideListHtml",
				"isIncompleteSuggest",
			] as const
		).map((k) => [k, "feature-list"] as [string, OverlayId]),
		["tagGroups", "tag-switcher"],
		["mapsightIconId", "traffic-style"],
		["state", "traffic-style"],
	]);
	for (const k of Object.keys(app?.properties ?? {})) m.set(k, "app-style");
	return m;
}

export interface PropertyRow {
	key: string;
	files: number;
	features: number;
	types: Record<string, number>;
	overlay: OverlayId | null;
}

function inventory(
	docs: Array<{name: string; doc: unknown}>,
	app?: AppProfile,
): PropertyRow[] {
	const rows = new Map<string, PropertyRow & {fileSet: Set<string>}>();
	const consumed = consumedProperties(app);
	for (const {name, doc} of docs) {
		const features =
			isObject(doc) && Array.isArray(doc.features) ? doc.features : [];
		for (const f of features) {
			if (!isObject(f) || !isObject(f.properties)) continue;
			for (const [k, v] of Object.entries(f.properties)) {
				const row = rows.get(k) ?? {
					key: k,
					files: 0,
					features: 0,
					types: {},
					overlay: consumed.get(k) ?? null,
					fileSet: new Set<string>(),
				};
				row.features++;
				row.fileSet.add(name);
				const t =
					v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
				row.types[t] = (row.types[t] ?? 0) + 1;
				rows.set(k, row);
			}
		}
	}
	return [...rows.values()]
		.map(({fileSet, ...r}) => ({...r, files: fileSet.size}))
		.sort((a, b) => b.features - a.features || a.key.localeCompare(b.key));
}

// ------------------------------------------------------------------ audit

export interface CorpusAudit {
	corpus: {
		dir: string;
		files: number;
		bytes: number;
		features: number;
		positions: number;
		sha256: string;
	};
	options: {app: string | null};
	files: FileAudit[];
	gate1: {
		zodVsAjv: {
			files: number;
			agreeingFiles: number;
			cells: number;
			agreeingCells: number;
		};
	};
	ruleTotals: Array<{
		rule: string;
		overlay: OverlayId;
		severity: string;
		files: number;
		findings: number;
	}>;
	ids: {
		total: Omit<IdCensus, "examples">;
		policies: Array<{
			id: PolicyId;
			title: string;
			note: string;
			passingFiles: number;
			findings: number;
		}>;
		perFilePolicy: Record<string, Record<PolicyId, boolean>>;
	};
	properties: PropertyRow[];
	zodIsolated: Record<
		string,
		Record<OverlayId, {detect: boolean; error: string[]; strict: string[]}>
	>;
}

export function auditCorpus(dir: string, app?: AppProfile): CorpusAudit {
	const names = fs
		.readdirSync(dir)
		.filter((n) => n.endsWith(".geojson") || n.endsWith(".json"))
		.sort();
	const docs = names.map((name) => {
		const raw = fs.readFileSync(path.join(dir, name));
		return {name, raw, doc: JSON.parse(raw.toString("utf8")) as unknown};
	});
	const options = app ? {app} : {};
	const files: FileAudit[] = [];
	const zodIsolated: CorpusAudit["zodIsolated"] = {};
	let cells = 0;
	let agreeingCells = 0;
	const ruleFiles = new Map<string, {files: Set<string>; findings: number}>();

	for (const {name, raw, doc} of docs) {
		const z: Classification = classify(doc, zodBackend, {options});
		const a: Classification = classify(doc, ajvBackend, {options});
		const cmp = compareClassifications(z, a);
		const columns = [...OVERLAY_ORDER, "composed"];
		cells += columns.length;
		const badColumns = new Set(cmp.mismatches.map((m) => m.column));
		agreeingCells += columns.filter((c) => !badColumns.has(c)).length;
		const g = geometryStats(doc);
		const overlays = {} as FileAudit["overlays"];
		for (const id of OVERLAY_ORDER) {
			overlays[id] = {
				status: z.overlays[id].status,
				ajv: a.overlays[id].status,
				agree: !badColumns.has(id),
				rules: ruleCounts(z.overlays[id].strict),
			};
		}
		for (const f of z.composed.strict) {
			const r = ruleFiles.get(f.rule) ?? {
				files: new Set<string>(),
				findings: 0,
			};
			r.files.add(name);
			r.findings++;
			ruleFiles.set(f.rule, r);
		}
		const isolated = {} as Record<
			OverlayId,
			{detect: boolean; error: string[]; strict: string[]}
		>;
		for (const id of OVERLAY_ORDER) {
			const available = id !== "app-style" || Boolean(options.app);
			isolated[id] = available
				? {
						detect: zodBackend.detect(id, doc, options),
						error: findingKeys(
							zodBackend.validate(
								{overlays: [id], level: "error", options},
								doc,
							),
						),
						strict: findingKeys(
							zodBackend.validate(
								{overlays: [id], level: "strict", options},
								doc,
							),
						),
					}
				: {detect: false, error: [], strict: []};
		}
		zodIsolated[name] = isolated;
		files.push({
			name,
			bytes: raw.length,
			sha256: createHash("sha256").update(raw).digest("hex"),
			features: g.features,
			geometryTypes: g.types,
			bbox: g.bbox,
			bounds: g.bounds,
			positions: g.positions,
			ids: idCensus(doc),
			overlays,
			composed: {
				status: z.composed.status,
				ajv: a.composed.status,
				agree: !badColumns.has("composed"),
				overlays: z.composed.overlays,
				rules: ruleCounts(z.composed.strict),
			},
			agreement: {zodAjv: cmp.agree, mismatches: cmp.mismatches.length},
		});
	}

	const perFilePolicy: CorpusAudit["ids"]["perFilePolicy"] = {};
	const policyTotals = Object.fromEntries(
		ID_POLICIES.map((p) => [p.id, {pass: 0, findings: 0}]),
	) as Record<PolicyId, {pass: number; findings: number}>;
	for (const {name, doc} of docs) {
		const o = policyOutcome(doc);
		perFilePolicy[name] = Object.fromEntries(
			ID_POLICIES.map((p) => [p.id, o[p.id].pass]),
		) as Record<PolicyId, boolean>;
		for (const p of ID_POLICIES) {
			policyTotals[p.id].pass += o[p.id].pass ? 1 : 0;
			policyTotals[p.id].findings += o[p.id].findings;
		}
	}

	const corpusHash = createHash("sha256");
	for (const f of files) corpusHash.update(`${f.name}:${f.sha256}\n`);
	return {
		corpus: {
			dir: path.basename(dir),
			files: files.length,
			bytes: files.reduce((s, f) => s + f.bytes, 0),
			features: files.reduce((s, f) => s + f.features, 0),
			positions: files.reduce((s, f) => s + f.positions, 0),
			sha256: corpusHash.digest("hex"),
		},
		options: {app: app?.name ?? null},
		files,
		gate1: {
			zodVsAjv: {
				files: files.length,
				agreeingFiles: files.filter((f) => f.agreement.zodAjv).length,
				cells,
				agreeingCells,
			},
		},
		ruleTotals: [...ruleFiles]
			.map(([rule, r]) => ({
				rule,
				overlay: ruleById(rule)?.overlay ?? "geojson",
				severity: ruleById(rule)?.severity ?? "error",
				files: r.files.size,
				findings: r.findings,
			}))
			.sort(
				(a, b) =>
					OVERLAY_ORDER.indexOf(a.overlay) -
						OVERLAY_ORDER.indexOf(b.overlay) ||
					a.rule.localeCompare(b.rule),
			),
		ids: {
			total: sumCensus(files.map((f) => f.ids)),
			policies: ID_POLICIES.map((p) => ({
				...p,
				passingFiles: policyTotals[p.id].pass,
				findings: policyTotals[p.id].findings,
			})),
			perFilePolicy,
		},
		properties: inventory(docs, app),
		zodIsolated,
	};
}

export {OVERLAYS};
