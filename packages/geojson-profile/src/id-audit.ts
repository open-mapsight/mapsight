// feature.id vs properties.id census and importer id normaliser.
import {isObject} from "./dsl.ts";

export type IdCase =
	| "featureOnly"
	| "propertiesOnly"
	| "bothEqual"
	| "bothLooseEqual"
	| "bothMismatch"
	| "neither";

export interface IdCensus {
	features: number;
	cases: Record<IdCase, number>;
	/** Type pairs for features that carry both ids, e.g. "string/number". */
	typePairs: Record<string, number>;
	featureIdTypes: Record<string, number>;
	propertiesIdTypes: Record<string, number>;
	/** Mismatches where feature.id starts with String(properties.id). */
	mismatchPrefixDerived: number;
	/** Mismatches where feature.id = String(properties.id) + 32 hex chars (an md5-style suffix). */
	mismatchHashSuffix: number;
	duplicateFeatureIds: number;
	duplicatePropertiesIds: number;
	/** The duplicated feature ids (first few). */
	duplicateExamples: string[];
	emptyIds: number;
	examples: Partial<
		Record<
			IdCase,
			Array<{index: number; featureId: unknown; propertiesId: unknown}>
		>
	>;
}

const typeName = (v: unknown) =>
	v === null ? "null" : Array.isArray(v) ? "array" : typeof v;

export function idCensus(doc: unknown): IdCensus {
	const c: IdCensus = {
		features: 0,
		cases: {
			featureOnly: 0,
			propertiesOnly: 0,
			bothEqual: 0,
			bothLooseEqual: 0,
			bothMismatch: 0,
			neither: 0,
		},
		typePairs: {},
		featureIdTypes: {},
		propertiesIdTypes: {},
		mismatchPrefixDerived: 0,
		mismatchHashSuffix: 0,
		duplicateFeatureIds: 0,
		duplicatePropertiesIds: 0,
		duplicateExamples: [],
		emptyIds: 0,
		examples: {},
	};
	const features =
		isObject(doc) && Array.isArray(doc.features) ? doc.features : [];
	const seen = new Set<string>();
	const seenP = new Set<string>();
	features.forEach((f, index) => {
		c.features++;
		const hasF = isObject(f) && f.id !== undefined && f.id !== null;
		const props =
			isObject(f) && isObject(f.properties) ? f.properties : undefined;
		const hasP =
			props !== undefined && props.id !== undefined && props.id !== null;
		const fid = hasF ? f.id : undefined;
		const pid = hasP ? props.id : undefined;
		if (hasF) {
			const tn = typeName(fid);
			c.featureIdTypes[tn] = (c.featureIdTypes[tn] ?? 0) + 1;
			const key = String(fid);
			if (seen.has(key)) {
				c.duplicateFeatureIds++;
				if (c.duplicateExamples.length < 5)
					c.duplicateExamples.push(key);
			}
			seen.add(key);
			if (typeof fid === "string" && !/\S/.test(fid)) c.emptyIds++;
		}
		if (hasP) {
			const tn = typeName(pid);
			c.propertiesIdTypes[tn] = (c.propertiesIdTypes[tn] ?? 0) + 1;
			if (seenP.has(String(pid))) c.duplicatePropertiesIds++;
			seenP.add(String(pid));
		}
		let kase: IdCase;
		if (hasF && hasP) {
			const pair = `${typeName(fid)}/${typeName(pid)}`;
			c.typePairs[pair] = (c.typePairs[pair] ?? 0) + 1;
			if (fid === pid) kase = "bothEqual";
			else if (String(fid) === String(pid)) kase = "bothLooseEqual";
			else {
				kase = "bothMismatch";
				if (String(fid).startsWith(String(pid)))
					c.mismatchPrefixDerived++;
				if (
					new RegExp(
						`^${String(pid).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[0-9a-f]{32}$`,
					).test(String(fid))
				) {
					c.mismatchHashSuffix++;
				}
			}
		} else {
			kase = hasF ? "featureOnly" : hasP ? "propertiesOnly" : "neither";
		}
		c.cases[kase]++;
		const ex = (c.examples[kase] ??= []);
		if (ex.length < 2) ex.push({index, featureId: fid, propertiesId: pid});
	});
	return c;
}

export function sumCensus(list: IdCensus[]): Omit<IdCensus, "examples"> {
	const total = idCensus({features: []});
	for (const c of list) {
		total.features += c.features;
		for (const k of Object.keys(total.cases) as IdCase[]) {
			total.cases[k] += c.cases[k];
		}
		for (const [field, from] of [
			["typePairs", c.typePairs],
			["featureIdTypes", c.featureIdTypes],
			["propertiesIdTypes", c.propertiesIdTypes],
		] as const) {
			for (const [k, v] of Object.entries(from)) {
				total[field][k] = (total[field][k] ?? 0) + v;
			}
		}
		total.mismatchPrefixDerived += c.mismatchPrefixDerived;
		total.mismatchHashSuffix += c.mismatchHashSuffix;
		total.duplicateFeatureIds += c.duplicateFeatureIds;
		total.duplicatePropertiesIds += c.duplicatePropertiesIds;
		total.duplicateExamples.push(...c.duplicateExamples);
		total.emptyIds += c.emptyIds;
	}
	total.duplicateExamples = total.duplicateExamples.slice(0, 10);
	const {examples: _e, ...rest} = total;
	return rest;
}

/** Id normalisation an importer can apply before validation. */
export type NormalizeStrategy = "copy-missing" | "feature-wins";

export function normalizeIds(
	doc: unknown,
	strategy: NormalizeStrategy = "copy-missing",
): {doc: unknown; changed: number} {
	if (!isObject(doc) || !Array.isArray(doc.features))
		return {doc, changed: 0};
	let changed = 0;
	const features = (doc.features as unknown[]).map((f: unknown): unknown => {
		if (!isObject(f)) return f;
		const props = isObject(f.properties)
			? {...f.properties}
			: f.properties === null || f.properties === undefined
				? {}
				: f.properties;
		if (!isObject(props)) return f;
		const out: Record<string, unknown> = {...f, properties: props};
		const hasF = f.id !== undefined && f.id !== null;
		const hasP = props.id !== undefined && props.id !== null;
		if (hasF && !hasP) {
			props.id = f.id;
			changed++;
		} else if (!hasF && hasP) {
			out.id = props.id;
			changed++;
		} else if (
			hasF &&
			hasP &&
			f.id !== props.id &&
			strategy === "feature-wins"
		) {
			props.id = f.id;
			changed++;
		}
		return out;
	});
	return {doc: {...doc, features}, changed};
}
