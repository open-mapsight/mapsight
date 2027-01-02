// The Ajv-free half of validation: Finding construction, the cached profile
// lookup, the Zod backend and the agreement key. Kept separate from
// validate.ts so browser consumers need neither Ajv nor eval.
import {
	type Profile,
	type ProfileRequest,
	composeProfile,
	detects,
	profileKey,
} from "./compose.ts";
import {RULE_MESSAGE} from "./dsl.ts";
import {ruleById} from "./overlays/index.ts";
import type {Finding, OverlayId, ProfileOptions} from "./types.ts";

export type BackendName = "zod" | "ajv";

export interface Backend {
	name: BackendName;
	validate(req: ProfileRequest, doc: unknown): Finding[];
	detect(overlay: OverlayId, doc: unknown, options?: ProfileOptions): boolean;
}

function pointer(path: ReadonlyArray<PropertyKey>): string {
	return path
		.map((p) => `/${String(p).replaceAll("~", "~0").replaceAll("/", "~1")}`)
		.join("");
}

function featureIndex(path: ReadonlyArray<PropertyKey>): number | null {
	return path[0] === "features" && typeof path[1] === "number"
		? path[1]
		: null;
}

export function sortFindings(list: Finding[]): Finding[] {
	return list.sort(
		(a, b) =>
			(a.feature ?? -1) - (b.feature ?? -1) ||
			a.rule.localeCompare(b.rule) ||
			a.path.localeCompare(b.path),
	);
}

export function finding(
	rule: string,
	path: ReadonlyArray<PropertyKey>,
	message: string,
): Finding {
	const def = ruleById(rule);
	return {
		rule,
		severity: def?.severity ?? "error",
		feature: featureIndex(path),
		path: pointer(path),
		message,
	};
}

const profiles = new Map<string, Profile>();
export function cachedProfile(req: ProfileRequest): Profile {
	const key =
		profileKey(req.overlays, req.level ?? "error", req.options) +
		(req.preserveOrder ? `#${req.overlays.join(",")}` : "");
	let p = profiles.get(key);
	if (!p) {
		p = composeProfile(req);
		profiles.set(key, p);
	}
	return p;
}

export function zodFindings(profile: Profile, doc: unknown): Finding[] {
	const r = profile.schema.safeParse(doc);
	if (r.success) return [];
	return sortFindings(
		r.error.issues.map((iss) => {
			const m = RULE_MESSAGE.exec(iss.message);
			return finding(
				m?.[1] ?? `unmapped:${iss.code}`,
				iss.path,
				iss.message,
			);
		}),
	);
}

export const zodBackend: Backend = {
	name: "zod",
	validate: (req, doc) => zodFindings(cachedProfile(req), doc),
	detect: (overlay, doc, options) => detects(overlay, doc, options),
};

/** Distinct `rule@feature` keys — the unit the agreement gates compare. */
export function findingKeys(list: Finding[]): string[] {
	return [
		...new Set(list.map((f) => `${f.rule}@${f.feature ?? "root"}`)),
	].sort();
}
