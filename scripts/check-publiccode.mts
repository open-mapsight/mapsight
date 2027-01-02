import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type YamlValue =
	string | number | boolean | null | YamlValue[] | {[key: string]: YamlValue};

type Line = {
	indent: number;
	text: string;
	raw: string;
	lineNo: number;
};

const ALLOWED_VERSIONS = new Set([
	"0",
	"0.2",
	"0.2.0",
	"0.2.1",
	"0.2.2",
	"0.3",
	"0.3.0",
	"0.4",
	"0.4.0",
	"0.5",
	"0.5.0",
	"0.6",
	"0.6.0",
	"0.7",
	"0.7.0",
	"0.8",
	"0.8.0",
]);

const ALLOWED_TOP_KEYS = new Set([
	"IT",
	"applicationSuite",
	"categories",
	"dependsOn",
	"description",
	"developmentStatus",
	"fundedBy",
	"inputTypes",
	"intendedAudience",
	"isBasedOn",
	"it",
	"landingURL",
	"legal",
	"localisation",
	"logo",
	"maintenance",
	"monochromeLogo",
	"name",
	"organisation",
	"outputTypes",
	"platforms",
	"publiccodeYmlVersion",
	"releaseDate",
	"roadmap",
	"softwareType",
	"softwareVersion",
	"supports",
	"url",
	"usedBy",
]);

const REQUIRED_TOP_KEYS = [
	"publiccodeYmlVersion",
	"name",
	"url",
	"platforms",
	"developmentStatus",
	"softwareType",
	"description",
	"legal",
	"maintenance",
	"localisation",
] as const;

const ALLOWED_DEVELOPMENT_STATUS = new Set([
	"concept",
	"development",
	"beta",
	"stable",
	"obsolete",
]);

const ALLOWED_SOFTWARE_TYPES = new Set([
	"standalone/mobile",
	"standalone/iot",
	"standalone/desktop",
	"standalone/web",
	"standalone/backend",
	"standalone/other",
	"addon",
	"library",
	"configurationFiles",
]);

/** Controlled category vocabulary from the official publiccode.yml JSON Schema. */
const ALLOWED_CATEGORIES = new Set([
	"accounting",
	"agile-project-management",
	"applicant-tracking",
	"application-development",
	"appointment-scheduling",
	"backup",
	"billing-and-invoicing",
	"blog",
	"budgeting",
	"business-intelligence",
	"business-process-management",
	"cad",
	"call-center-management",
	"cloud-management",
	"collaboration",
	"communications",
	"compliance-management",
	"contact-management",
	"content-management",
	"crm",
	"customer-service-and-support",
	"data-analytics",
	"data-collection",
	"data-visualization",
	"design",
	"design-system",
	"digital-asset-management",
	"digital-citizenship",
	"document-management",
	"donor-management",
	"e-commerce",
	"e-signature",
	"educational-content",
	"email-management",
	"email-marketing",
	"employee-management",
	"enterprise-project-management",
	"enterprise-social-networking",
	"erp",
	"event-management",
	"facility-management",
	"feedback-and-reviews-management",
	"financial-reporting",
	"fleet-management",
	"fundraising",
	"gamification",
	"geographic-information-systems",
	"grant-management",
	"graphic-design",
	"help-desk",
	"hr",
	"ide",
	"identity-management",
	"instant-messaging",
	"integrated-library-system",
	"inventory-management",
	"it-asset-management",
	"it-development",
	"it-management",
	"it-security",
	"it-service-management",
	"knowledge-management",
	"learning-management-system",
	"marketing",
	"mind-mapping",
	"mobile-marketing",
	"mobile-payment",
	"network-management",
	"office",
	"online-booking",
	"online-community",
	"other",
	"payment-gateway",
	"payroll",
	"predictive-analysis",
	"procurement",
	"productivity-suite",
	"project-collaboration",
	"project-management",
	"property-management",
	"real-estate-management",
	"regulations-and-directives",
	"remote-support",
	"resource-management",
	"sales-management",
	"seo",
	"service-desk",
	"social-media-management",
	"survey",
	"talent-management",
	"task-management",
	"taxes-management",
	"test-management",
	"time-management",
	"time-tracking",
	"translation",
	"video-conferencing",
	"video-editing",
	"visitor-management",
	"voip",
	"warehouse-management",
	"web-collaboration",
	"web-conferencing",
	"website-builder",
	"whistleblowing",
	"workflow-management",
]);

/** Non-deprecated intendedAudience.scope tags from the official publiccode.yml JSON Schema. */
const ALLOWED_SCOPES = new Set([
	"agriculture",
	"culture",
	"defence",
	"education",
	"emergency-services",
	"employment",
	"energy",
	"environment",
	"finance-and-economic-development",
	"foreign-affairs",
	"healthcare",
	"infrastructures",
	"justice",
	"local-authorities",
	"manufacturing",
	"research",
	"science-and-technology",
	"security",
	"society",
	"sport",
	"tourism",
	"transportation",
	"welfare",
]);

const ALLOWED_DESCRIPTION_KEYS = new Set([
	"apiDocumentation",
	"awards",
	"documentation",
	"features",
	"genericName",
	"localisedName",
	"longDescription",
	"screenshots",
	"shortDescription",
	"videos",
]);

const ALLOWED_LEGAL_KEYS = new Set([
	"authorsFile",
	"license",
	"mainCopyrightOwner",
	"repoOwner",
]);

const ALLOWED_MAINTENANCE_KEYS = new Set(["contacts", "contractors", "type"]);
const ALLOWED_MAINTENANCE_TYPES = new Set([
	"internal",
	"contract",
	"community",
	"none",
]);
const ALLOWED_CONTACT_KEYS = new Set(["affiliation", "email", "name", "phone"]);
const ALLOWED_CONTRACTOR_KEYS = new Set(["email", "name", "until", "website"]);
const ALLOWED_LOCALISATION_KEYS = new Set([
	"availableLanguages",
	"localisationReady",
]);
const ALLOWED_AUDIENCE_KEYS = new Set([
	"countries",
	"scope",
	"unsupportedCountries",
]);

function stripInlineComment(value: string): string {
	let inSingle = false;
	let inDouble = false;
	for (let i = 0; i < value.length; i++) {
		const ch = value[i];
		if (ch === "'" && !inDouble) {
			inSingle = !inSingle;
		} else if (ch === '"' && !inSingle && value[i - 1] !== "\\") {
			inDouble = !inDouble;
		} else if (
			ch === "#" &&
			!inSingle &&
			!inDouble &&
			(i === 0 || value[i - 1] === " " || value[i - 1] === "\t")
		) {
			return value.slice(0, i).trimEnd();
		}
	}
	return value.trimEnd();
}

function parseScalar(raw: string): YamlValue {
	const value = stripInlineComment(raw).trim();
	if (value === "" || value === "null" || value === "~") {
		return null;
	}
	if (value === "true") {
		return true;
	}
	if (value === "false") {
		return false;
	}
	if (
		(value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
		(value.startsWith("'") && value.endsWith("'") && value.length >= 2)
	) {
		if (value.startsWith('"')) {
			return JSON.parse(value) as string;
		}
		return value.slice(1, -1).replace(/''/g, "'");
	}
	if (/^-?\d+(?:\.\d+)?$/.test(value)) {
		return Number(value);
	}
	return value;
}

function splitKeyValue(text: string): {key: string; rest: string} | null {
	let inSingle = false;
	let inDouble = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (ch === "'" && !inDouble) {
			inSingle = !inSingle;
		} else if (ch === '"' && !inSingle && text[i - 1] !== "\\") {
			inDouble = !inDouble;
		} else if (
			ch === ":" &&
			!inSingle &&
			!inDouble &&
			(i + 1 === text.length || text[i + 1] === " ")
		) {
			const key = text.slice(0, i).trim();
			const rest = text.slice(i + 1).trim();
			if (key.length > 0) {
				return {key, rest};
			}
		}
	}
	return null;
}

function foldBlockLines(
	blockLines: string[],
	mode: "|" | ">",
	chomp: "" | "-" | "+",
): string {
	let result: string;
	if (mode === "|") {
		result = blockLines.join("\n");
	} else {
		const paragraphs: string[] = [];
		let current: string[] = [];
		for (const line of blockLines) {
			if (line === "") {
				if (current.length > 0) {
					paragraphs.push(current.join(" "));
					current = [];
				}
				paragraphs.push("");
			} else {
				current.push(line);
			}
		}
		if (current.length > 0) {
			paragraphs.push(current.join(" "));
		}
		result = paragraphs.join("\n");
	}

	if (chomp === "-") {
		return result.replace(/\n+$/, "");
	}
	if (chomp === "+") {
		return `${result}\n`;
	}
	return `${result.replace(/\n+$/, "")}\n`;
}

/**
 * Minimal YAML parser covering the block-mapping, block-sequence, scalar, and
 * block-scalar (`|`, `|-`, `>`, `>-`) subset used in `publiccode.yml`.
 */
export function parsePubliccodeYaml(
	yamlText: string,
): Record<string, YamlValue> {
	const rawLines = yamlText.replace(/\r\n/g, "\n").split("\n");
	const lines: Line[] = [];

	for (let i = 0; i < rawLines.length; i++) {
		const raw = rawLines[i] ?? "";
		if (raw.includes("\t")) {
			throw new Error(
				`YAML line ${i + 1}: tabs are not allowed for indentation`,
			);
		}
		const trimmed = raw.trim();
		if (trimmed === "" || trimmed.startsWith("#")) {
			continue;
		}
		const indent = raw.length - raw.trimStart().length;
		lines.push({indent, text: trimmed, raw, lineNo: i + 1});
	}

	let idx = 0;

	function parseBlockScalar(
		parentIndent: number,
		indicator: string,
		headerLineNo: number,
	): string {
		const mode = indicator[0] as "|" | ">";
		const chomp = (indicator.slice(1) as "" | "-" | "+") || "";
		const startRawIdx = headerLineNo; // 0-based index of line after header
		let blockIndent: number | null = null;
		const collected: string[] = [];

		let rawCursor = startRawIdx;
		while (rawCursor < rawLines.length) {
			const rawLine = rawLines[rawCursor] ?? "";
			const trimmed = rawLine.trim();
			if (trimmed === "") {
				collected.push("");
				rawCursor++;
				continue;
			}
			const indent = rawLine.length - rawLine.trimStart().length;
			if (indent <= parentIndent) {
				break;
			}
			if (blockIndent === null) {
				blockIndent = indent;
			}
			if (indent < blockIndent) {
				throw new Error(
					`YAML line ${rawCursor + 1}: inconsistent block scalar indentation`,
				);
			}
			collected.push(rawLine.slice(blockIndent));
			rawCursor++;
		}

		// Advance `idx` past all lines consumed by this block scalar.
		while (idx < lines.length && (lines[idx]?.lineNo ?? 0) <= rawCursor) {
			idx++;
		}

		return foldBlockLines(collected, mode, chomp);
	}

	function parseSequence(baseIndent: number): YamlValue[] {
		const items: YamlValue[] = [];
		while (idx < lines.length) {
			const line = lines[idx]!;
			if (line.indent < baseIndent) {
				break;
			}
			if (line.indent > baseIndent || !line.text.startsWith("-")) {
				break;
			}
			const afterDash = line.text.slice(1).trim();
			const itemIndent = line.indent + 2;
			idx++;

			if (afterDash === "") {
				const next = lines[idx];
				if (!next || next.indent <= line.indent) {
					items.push(null);
				} else if (next.text.startsWith("-")) {
					items.push(parseSequence(next.indent));
				} else {
					items.push(parseMapping(next.indent));
				}
				continue;
			}

			const kv = splitKeyValue(afterDash);
			if (kv) {
				const obj: Record<string, YamlValue> = {};
				const blockMatch = /^([|>][-+]?)$/.exec(
					stripInlineComment(kv.rest).trim(),
				);
				if (blockMatch?.[1]) {
					obj[kv.key] = parseBlockScalar(
						itemIndent,
						blockMatch[1],
						line.lineNo,
					);
				} else if (kv.rest === "") {
					const next = lines[idx];
					if (next && next.indent > itemIndent) {
						obj[kv.key] = next.text.startsWith("-")
							? parseSequence(next.indent)
							: parseMapping(next.indent);
					} else {
						obj[kv.key] = null;
					}
				} else {
					obj[kv.key] = parseScalar(kv.rest);
				}

				if (idx < lines.length && lines[idx]!.indent >= itemIndent) {
					Object.assign(obj, parseMapping(lines[idx]!.indent));
				}
				items.push(obj);
			} else {
				items.push(parseScalar(afterDash));
			}
		}
		return items;
	}

	function parseMapping(baseIndent: number): Record<string, YamlValue> {
		const map: Record<string, YamlValue> = {};
		while (idx < lines.length) {
			const line = lines[idx]!;
			if (line.indent < baseIndent) {
				break;
			}
			if (line.indent > baseIndent) {
				throw new Error(
					`YAML line ${line.lineNo}: unexpected indentation`,
				);
			}
			if (line.text.startsWith("-")) {
				break;
			}

			const kv = splitKeyValue(line.text);
			if (!kv) {
				throw new Error(
					`YAML line ${line.lineNo}: expected "key: value", got "${line.text}"`,
				);
			}
			idx++;

			const restClean = stripInlineComment(kv.rest).trim();
			const blockMatch = /^([|>][-+]?)$/.exec(restClean);
			if (blockMatch?.[1]) {
				map[kv.key] = parseBlockScalar(
					line.indent,
					blockMatch[1],
					line.lineNo,
				);
			} else if (restClean === "") {
				const next = lines[idx];
				if (!next || next.indent <= line.indent) {
					map[kv.key] = null;
				} else if (next.text.startsWith("-")) {
					map[kv.key] = parseSequence(next.indent);
				} else {
					map[kv.key] = parseMapping(next.indent);
				}
			} else {
				map[kv.key] = parseScalar(restClean);
			}
		}
		return map;
	}

	if (lines.length === 0) {
		throw new Error("YAML document is empty");
	}
	if (lines[0]!.indent !== 0 || lines[0]!.text.startsWith("-")) {
		throw new Error("publiccode.yml root must be a YAML mapping");
	}
	return parseMapping(0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidHttpUri(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			(url.protocol === "https:" || url.protocol === "http:") &&
			url.hostname.length > 0 &&
			!/[<>]/.test(value)
		);
	} catch {
		return false;
	}
}

function isValidIsoDate(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) {
		return false;
	}
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

function isValidEmail(value: string): boolean {
	return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

function hasPlaceholderToken(value: string): boolean {
	return /<(?:group|name|organisation|organization|todo)>/i.test(value);
}

function checkAllowedKeys(
	obj: Record<string, unknown>,
	allowed: Set<string>,
	prefix: string,
	errors: string[],
): void {
	for (const key of Object.keys(obj)) {
		if (!allowed.has(key)) {
			errors.push(`${prefix}${key}: unknown property`);
		}
	}
}

/**
 * Validates a parsed `publiccode.yml` object against the publiccode.yml v0.4
 * / SchemaStore JSON Schema rules.
 */
export function validatePubliccode(doc: unknown): string[] {
	const errors: string[] = [];
	if (!isRecord(doc)) {
		return ["Root document must be a mapping"];
	}

	checkAllowedKeys(doc, ALLOWED_TOP_KEYS, "", errors);

	for (const key of REQUIRED_TOP_KEYS) {
		if (doc[key] === undefined || doc[key] === null) {
			errors.push(`${key}: required property is missing`);
		}
	}

	if (doc.publiccodeYmlVersion !== undefined) {
		if (
			typeof doc.publiccodeYmlVersion !== "string" ||
			!ALLOWED_VERSIONS.has(doc.publiccodeYmlVersion)
		) {
			errors.push(
				`publiccodeYmlVersion: must be a quoted valid version string (for example "0.4")`,
			);
		}
	}

	if (doc.name !== undefined) {
		if (
			typeof doc.name !== "string" ||
			doc.name.trim().length === 0 ||
			hasPlaceholderToken(doc.name)
		) {
			errors.push(
				"name: must be a non-empty string without placeholders",
			);
		}
	}

	for (const uriKey of ["url", "landingURL", "roadmap"] as const) {
		const value = doc[uriKey];
		if (value !== undefined) {
			if (typeof value !== "string" || !isValidHttpUri(value)) {
				errors.push(`${uriKey}: must be a valid http(s) URI`);
			}
		}
	}

	if (doc.releaseDate !== undefined) {
		if (
			typeof doc.releaseDate !== "string" ||
			!isValidIsoDate(doc.releaseDate)
		) {
			errors.push("releaseDate: must be a valid YYYY-MM-DD date string");
		}
	}

	if (
		doc.softwareVersion !== undefined &&
		typeof doc.softwareVersion !== "string"
	) {
		errors.push("softwareVersion: must be a string");
	}

	if (doc.platforms !== undefined) {
		const validSingle =
			typeof doc.platforms === "string" && doc.platforms.length > 0;
		const validArray =
			Array.isArray(doc.platforms) &&
			doc.platforms.length > 0 &&
			doc.platforms.every(
				(item) => typeof item === "string" && item.length > 0,
			);
		if (!validSingle && !validArray) {
			errors.push(
				"platforms: must be a non-empty string or string array",
			);
		}
	}

	if (doc.categories !== undefined) {
		if (!Array.isArray(doc.categories)) {
			errors.push("categories: must be an array");
		} else {
			for (const category of doc.categories) {
				if (
					typeof category !== "string" ||
					!ALLOWED_CATEGORIES.has(category)
				) {
					errors.push(
						`categories: "${String(category)}" is not in the official publiccode.yml category vocabulary`,
					);
				}
			}
		}
	}

	if (doc.developmentStatus !== undefined) {
		if (
			typeof doc.developmentStatus !== "string" ||
			!ALLOWED_DEVELOPMENT_STATUS.has(doc.developmentStatus)
		) {
			errors.push(
				`developmentStatus: must be one of ${[...ALLOWED_DEVELOPMENT_STATUS].join(", ")}`,
			);
		}
	}

	if (doc.softwareType !== undefined) {
		if (
			typeof doc.softwareType !== "string" ||
			!ALLOWED_SOFTWARE_TYPES.has(doc.softwareType)
		) {
			errors.push(
				`softwareType: must be one of ${[...ALLOWED_SOFTWARE_TYPES].join(", ")}`,
			);
		}
	}

	if (doc.localisation !== undefined) {
		if (!isRecord(doc.localisation)) {
			errors.push("localisation: must be an object");
		} else {
			checkAllowedKeys(
				doc.localisation,
				ALLOWED_LOCALISATION_KEYS,
				"localisation.",
				errors,
			);
			if (typeof doc.localisation.localisationReady !== "boolean") {
				errors.push(
					"localisation.localisationReady: must be a boolean",
				);
			}
			const langs = doc.localisation.availableLanguages;
			if (
				!Array.isArray(langs) ||
				langs.length === 0 ||
				!langs.every(
					(lang) =>
						typeof lang === "string" &&
						/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(lang),
				)
			) {
				errors.push(
					"localisation.availableLanguages: must be a non-empty array of BCP 47 language tags",
				);
			}
		}
	}

	if (doc.intendedAudience !== undefined) {
		if (!isRecord(doc.intendedAudience)) {
			errors.push("intendedAudience: must be an object");
		} else {
			checkAllowedKeys(
				doc.intendedAudience,
				ALLOWED_AUDIENCE_KEYS,
				"intendedAudience.",
				errors,
			);
			if (doc.intendedAudience.countries !== undefined) {
				const countries = doc.intendedAudience.countries;
				if (!Array.isArray(countries)) {
					errors.push("intendedAudience.countries: must be an array");
				} else {
					for (const code of countries) {
						if (
							typeof code !== "string" ||
							!/^[A-Z]{2}$/.test(code)
						) {
							errors.push(
								`intendedAudience.countries: "${String(code)}" must be an uppercase ISO 3166-1 alpha-2 code (e.g. DE)`,
							);
						}
					}
				}
			}
			if (doc.intendedAudience.scope !== undefined) {
				const scopes = doc.intendedAudience.scope;
				if (!Array.isArray(scopes)) {
					errors.push("intendedAudience.scope: must be an array");
				} else {
					for (const scope of scopes) {
						if (
							typeof scope !== "string" ||
							!ALLOWED_SCOPES.has(scope)
						) {
							errors.push(
								`intendedAudience.scope: "${String(scope)}" is not a valid non-deprecated scope tag`,
							);
						}
					}
				}
			}
		}
	}

	if (doc.description !== undefined) {
		if (
			!isRecord(doc.description) ||
			Object.keys(doc.description).length === 0
		) {
			errors.push(
				"description: must contain at least one language entry",
			);
		} else {
			let anyLongDescription = false;
			let anyFeatures = false;

			for (const [lang, entry] of Object.entries(doc.description)) {
				if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(lang)) {
					errors.push(
						`description.${lang}: invalid BCP 47 language key`,
					);
				}
				if (!isRecord(entry)) {
					errors.push(`description.${lang}: must be an object`);
					continue;
				}
				checkAllowedKeys(
					entry,
					ALLOWED_DESCRIPTION_KEYS,
					`description.${lang}.`,
					errors,
				);

				if (
					typeof entry.shortDescription !== "string" ||
					entry.shortDescription.trim().length === 0
				) {
					errors.push(
						`description.${lang}.shortDescription: required non-empty string`,
					);
				} else {
					if (entry.shortDescription.includes("\n")) {
						errors.push(
							`description.${lang}.shortDescription: must be a single line`,
						);
					}
					if (entry.shortDescription.length > 150) {
						errors.push(
							`description.${lang}.shortDescription: exceeds 150 characters (${entry.shortDescription.length})`,
						);
					}
				}

				if (entry.genericName !== undefined) {
					if (
						typeof entry.genericName !== "string" ||
						entry.genericName.length === 0 ||
						entry.genericName.length > 35
					) {
						errors.push(
							`description.${lang}.genericName: must be 1..35 characters`,
						);
					}
				}

				if (entry.longDescription !== undefined) {
					anyLongDescription = true;
					if (typeof entry.longDescription !== "string") {
						errors.push(
							`description.${lang}.longDescription: must be a string`,
						);
					} else if (
						entry.longDescription.length < 150 ||
						entry.longDescription.length > 10_000
					) {
						errors.push(
							`description.${lang}.longDescription: must be 150..10000 characters (${entry.longDescription.length})`,
						);
					}
				}

				if (entry.features !== undefined) {
					anyFeatures = true;
					if (
						!Array.isArray(entry.features) ||
						entry.features.length === 0 ||
						!entry.features.every(
							(f) => typeof f === "string" && f.trim().length > 0,
						)
					) {
						errors.push(
							`description.${lang}.features: must be a non-empty array of strings`,
						);
					}
				}

				for (const docUrlKey of [
					"documentation",
					"apiDocumentation",
				] as const) {
					const val = entry[docUrlKey];
					if (val !== undefined) {
						if (typeof val !== "string" || !isValidHttpUri(val)) {
							errors.push(
								`description.${lang}.${docUrlKey}: must be a valid http(s) URI`,
							);
						}
					}
				}
			}

			if (!anyLongDescription) {
				errors.push(
					"description: at least one language must provide longDescription",
				);
			}
			if (!anyFeatures) {
				errors.push(
					"description: at least one language must provide features",
				);
			}
		}
	}

	if (doc.legal !== undefined) {
		if (!isRecord(doc.legal)) {
			errors.push("legal: must be an object");
		} else {
			checkAllowedKeys(doc.legal, ALLOWED_LEGAL_KEYS, "legal.", errors);
			if (
				typeof doc.legal.license !== "string" ||
				doc.legal.license.trim().length === 0
			) {
				errors.push("legal.license: required non-empty SPDX string");
			}
			for (const strKey of [
				"mainCopyrightOwner",
				"repoOwner",
				"authorsFile",
			] as const) {
				const val = doc.legal[strKey];
				if (val !== undefined) {
					if (
						typeof val !== "string" ||
						val.trim().length === 0 ||
						hasPlaceholderToken(val)
					) {
						errors.push(
							`legal.${strKey}: must be a non-empty string without placeholders`,
						);
					}
				}
			}
		}
	}

	if (doc.maintenance !== undefined) {
		if (!isRecord(doc.maintenance)) {
			errors.push("maintenance: must be an object");
		} else {
			checkAllowedKeys(
				doc.maintenance,
				ALLOWED_MAINTENANCE_KEYS,
				"maintenance.",
				errors,
			);
			const type = doc.maintenance.type;
			if (
				typeof type !== "string" ||
				!ALLOWED_MAINTENANCE_TYPES.has(type)
			) {
				errors.push(
					`maintenance.type: must be one of ${[...ALLOWED_MAINTENANCE_TYPES].join(", ")}`,
				);
			}

			if (type === "internal" || type === "community") {
				if (
					!Array.isArray(doc.maintenance.contacts) ||
					doc.maintenance.contacts.length === 0
				) {
					errors.push(
						`maintenance.contacts: required non-empty array when maintenance.type is "${type}"`,
					);
				}
			}

			if (type === "contract") {
				if (
					!Array.isArray(doc.maintenance.contractors) ||
					doc.maintenance.contractors.length === 0
				) {
					errors.push(
						'maintenance.contractors: required non-empty array when maintenance.type is "contract"',
					);
				}
			} else if (doc.maintenance.contractors !== undefined) {
				errors.push(
					'maintenance.contractors: only allowed when maintenance.type is "contract"',
				);
			}

			if (Array.isArray(doc.maintenance.contacts)) {
				for (const [i, contact] of doc.maintenance.contacts.entries()) {
					if (!isRecord(contact)) {
						errors.push(
							`maintenance.contacts[${i}]: must be an object`,
						);
						continue;
					}
					checkAllowedKeys(
						contact,
						ALLOWED_CONTACT_KEYS,
						`maintenance.contacts[${i}].`,
						errors,
					);
					if (
						typeof contact.name !== "string" ||
						contact.name.trim().length === 0 ||
						hasPlaceholderToken(contact.name)
					) {
						errors.push(
							`maintenance.contacts[${i}].name: required non-empty string without placeholders`,
						);
					}
					if (
						contact.email !== undefined &&
						(typeof contact.email !== "string" ||
							!isValidEmail(contact.email))
					) {
						errors.push(
							`maintenance.contacts[${i}].email: must be a valid email address`,
						);
					}
				}
			}

			if (Array.isArray(doc.maintenance.contractors)) {
				for (const [
					i,
					contractor,
				] of doc.maintenance.contractors.entries()) {
					if (!isRecord(contractor)) {
						errors.push(
							`maintenance.contractors[${i}]: must be an object`,
						);
						continue;
					}
					checkAllowedKeys(
						contractor,
						ALLOWED_CONTRACTOR_KEYS,
						`maintenance.contractors[${i}].`,
						errors,
					);
					if (
						typeof contractor.name !== "string" ||
						contractor.name.trim().length === 0
					) {
						errors.push(
							`maintenance.contractors[${i}].name: required non-empty string`,
						);
					}
					if (
						typeof contractor.until !== "string" ||
						!isValidIsoDate(contractor.until)
					) {
						errors.push(
							`maintenance.contractors[${i}].until: required valid YYYY-MM-DD date`,
						);
					}
				}
			}
		}
	}

	return errors;
}

export function checkPubliccodeFile(
	filePath: string = path.join(ROOT, "publiccode.yml"),
): string[] {
	const text = readFileSync(filePath, "utf8");
	const parsed = parsePubliccodeYaml(text);
	return validatePubliccode(parsed);
}

function main(): void {
	const target = process.argv[2]
		? path.resolve(process.argv[2])
		: path.join(ROOT, "publiccode.yml");

	try {
		const errors = checkPubliccodeFile(target);
		if (errors.length === 0) {
			console.log(
				`publiccode.yml check passed (${path.relative(ROOT, target) || target}).`,
			);
			return;
		}
		console.error("publiccode.yml validation failed:\n");
		for (const err of errors) {
			console.error(`  - ${err}`);
		}
		process.exitCode = 1;
	} catch (error) {
		console.error(
			`publiccode.yml parse failed: ${error instanceof Error ? error.message : String(error)}`,
		);
		process.exitCode = 1;
	}
}

const isDirectRun =
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
	main();
}
