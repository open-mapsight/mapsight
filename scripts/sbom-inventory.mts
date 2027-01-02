import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_OUT_DIR = path.join(ROOT, "artifacts", "sbom");
const FALLBACK_TIMESTAMP = "1970-01-01T00:00:00.000Z";

export const SBOM_ARTIFACT_FILES = [
	"bom.cdx.json",
	"bom.spdx.json",
	"bom.prod.cdx.json",
	"bom.prod.spdx.json",
	"license-report.json",
	"license-report.md",
] as const;

export type DependencyScope = "prod" | "dev";

export type RiskClassification =
	| "allowed"
	| "allowed-attribution"
	| "weak-copyleft-reviewed"
	| "weak-copyleft-unreviewed"
	| "unlisted"
	| "unknown-or-missing"
	| "strong-copyleft";

export type ReviewedWeakCopyleftException = {
	pattern: string;
	license: string;
	scope: DependencyScope | "any";
	rationale: string;
};

export type LicensePolicy = {
	allowedPermissive: readonly string[];
	allowedAttribution: readonly string[];
	weakCopyleft: readonly string[];
	strongCopyleftPrefixes: readonly string[];
	strongCopyleftExact: readonly string[];
	reviewedWeakCopyleftPackages: readonly ReviewedWeakCopyleftException[];
};

export const DEFAULT_LICENSE_POLICY: LicensePolicy = {
	allowedPermissive: [
		"0BSD",
		"Apache-2.0",
		"BlueOak-1.0.0",
		"BSD-2-Clause",
		"BSD-2-Clause-Patent",
		"BSD-3-Clause",
		"BSL-1.0",
		"CC0-1.0",
		"ISC",
		"MIT",
		"MIT-0",
		"PSF-2.0",
		"Python-2.0",
		"Unlicense",
		"UPL-1.0",
		"Zlib",
	],
	allowedAttribution: ["CC-BY-3.0", "CC-BY-4.0"],
	weakCopyleft: [
		"CDDL-1.0",
		"CDDL-1.1",
		"CPL-1.0",
		"EPL-1.0",
		"EPL-2.0",
		"LGPL-2.0-only",
		"LGPL-2.0-or-later",
		"LGPL-2.1-only",
		"LGPL-2.1-or-later",
		"LGPL-3.0-only",
		"LGPL-3.0-or-later",
		"MPL-1.1",
		"MPL-2.0",
	],
	strongCopyleftPrefixes: [
		"AGPL-",
		"CPAL-",
		"EUPL-",
		"GPL-",
		"OSL-",
		"RPL-",
		"SSPL-",
	],
	strongCopyleftExact: ["AGPL", "GPL", "Sleepycat"],
	reviewedWeakCopyleftPackages: [
		{
			pattern: "@img/sharp-libvips-*",
			license: "LGPL-3.0-or-later",
			scope: "any",
			rationale:
				"Dynamically linked libvips native binary pulled via sharp in @mapsight/traffic-style and mapsight-next-starter; server/build-time image processing only, not shipped in browser bundles.",
		},
		{
			pattern: "axe-core",
			license: "MPL-2.0",
			scope: "any",
			rationale:
				"File-level weak-copyleft accessibility audit engine used by the @mapsight/a11y-audit CLI package; not shipped in browser bundles.",
		},
		{
			pattern: "lightningcss",
			license: "MPL-2.0",
			scope: "any",
			rationale:
				"File-level weak-copyleft CSS bundler/minifier used at build time by @mapsight/vite-host-embed; not shipped in browser bundles.",
		},
		{
			pattern: "lightningcss-*",
			license: "MPL-2.0",
			scope: "any",
			rationale:
				"Platform-specific native binary companion for lightningcss used at build time by @mapsight/vite-host-embed; not shipped in browser bundles.",
		},
	],
};

// --- CycloneDX & SPDX structural types ---

export type CycloneDxLicenseEntry = {
	license?: {id?: string; name?: string};
	expression?: string;
};

export type CycloneDxHash = {
	alg: string;
	content: string;
};

export type CycloneDxExternalReference = {
	type: string;
	url: string;
	hashes?: CycloneDxHash[];
};

export type CycloneDxComponent = {
	type: string;
	name: string;
	version: string;
	purl?: string;
	"bom-ref": string;
	group?: string;
	description?: string;
	author?: string;
	scope?: string;
	licenses?: CycloneDxLicenseEntry[];
	externalReferences?: CycloneDxExternalReference[];
};

export type CycloneDxDependency = {
	ref: string;
	dependsOn?: string[];
};

export type CycloneDxDocument = {
	$schema?: string;
	bomFormat: string;
	specVersion: string;
	serialNumber: string;
	version: number;
	metadata: {
		timestamp: string;
		lifecycles?: Array<{phase: string}>;
		tools?: {
			components?: Array<{
				type: string;
				name: string;
				version?: string;
			}>;
		};
		component: {
			type: string;
			name: string;
			version?: string;
			purl?: string;
			"bom-ref": string;
			group?: string;
			licenses?: CycloneDxLicenseEntry[];
			externalReferences?: CycloneDxExternalReference[];
		};
	};
	components: CycloneDxComponent[];
	dependencies: CycloneDxDependency[];
};

export type SpdxExternalRef = {
	referenceCategory: string;
	referenceType: string;
	referenceLocator: string;
};

export type SpdxChecksum = {
	algorithm: string;
	checksumValue: string;
};

export type SpdxPackage = {
	SPDXID: string;
	name: string;
	versionInfo: string;
	downloadLocation: string;
	filesAnalyzed: boolean;
	primaryPackagePurpose?: string;
	externalRefs?: SpdxExternalRef[];
	checksums?: SpdxChecksum[];
	licenseConcluded?: string;
	licenseDeclared?: string;
	copyrightText?: string;
	homepage?: string;
	description?: string;
	supplier?: string;
};

export type SpdxRelationship = {
	spdxElementId: string;
	relatedSpdxElement: string;
	relationshipType: string;
};

export type SpdxDocument = {
	spdxVersion: string;
	dataLicense: string;
	SPDXID: string;
	name: string;
	documentNamespace: string;
	creationInfo: {
		created: string;
		creators: string[];
	};
	packages: SpdxPackage[];
	relationships: SpdxRelationship[];
};

export type PnpmLicenseEntry = {
	name: string;
	versions: string[];
	paths?: string[];
	license?: string;
	author?: string;
	homepage?: string;
	description?: string;
};

export type PnpmLicensesJson = Record<string, PnpmLicenseEntry[]>;

export type EvaluatedPackageLicense = {
	name: string;
	version: string;
	scope: DependencyScope;
	license: string;
	classification: RiskClassification;
	effectiveLicense: string;
	violation: boolean;
	rationale?: string;
	homepage?: string;
};

export type UninstalledOptionalPackage = {
	name: string;
	version: string;
	purl: string;
	scope: DependencyScope;
};

export type LicenseCountEntry = {
	license: string;
	count: number;
};

export type LicenseReport = {
	schemaVersion: 1;
	timestamp: string;
	pnpmVersion: string;
	passed: boolean;
	counts: {
		installedTotal: number;
		installedProd: number;
		installedDevOnly: number;
		sbomFullComponents: number;
		sbomProdComponents: number;
		uniqueLicensesAll: number;
		uniqueLicensesProd: number;
		uniqueLicensesDevOnly: number;
		violations: number;
		reviewedWeakCopyleft: number;
		attributionNotices: number;
		uninstalledPlatformOptional: number;
	};
	uniqueLicenses: {
		all: LicenseCountEntry[];
		prod: LicenseCountEntry[];
		devOnly: LicenseCountEntry[];
	};
	flagged: {
		violations: EvaluatedPackageLicense[];
		reviewedWeakCopyleft: EvaluatedPackageLicense[];
		attributionNotices: EvaluatedPackageLicense[];
		uninstalledPlatformOptional: UninstalledOptionalPackage[];
	};
	policy: LicensePolicy;
	packages: EvaluatedPackageLicense[];
};

export type ArtifactManifestEntry = {
	file: string;
	bytes: number;
	sha256: string;
};

export type ArtifactManifest = {
	schemaVersion: 1;
	timestamp: string;
	pnpmVersion: string;
	cyclonedxSpecVersion: string;
	spdxVersion: string;
	files: ArtifactManifestEntry[];
};

export type ValidationResult = {
	valid: boolean;
	errors: string[];
};

// --- Helpers ---

function compareLex(a: string, b: string): number {
	if (a < b) {
		return -1;
	}
	if (a > b) {
		return 1;
	}
	return 0;
}

export function deterministicUuidV5(input: string): string {
	const hash = createHash("sha256").update(input, "utf8").digest();
	const bytes = Buffer.from(hash.subarray(0, 16));
	bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
	bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
	const hex = bytes.toString("hex");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function sha256Hex(content: string | Buffer): string {
	return createHash("sha256").update(content).digest("hex");
}

function normalizeIsoTimestamp(raw: string): string {
	const parsed = new Date(raw);
	if (Number.isNaN(parsed.getTime())) {
		throw new Error(`Invalid ISO timestamp: "${raw}"`);
	}
	return parsed.toISOString();
}

export function resolveDeterministicTimestamp(
	repoRoot: string = ROOT,
	overrideIso?: string,
	env: NodeJS.ProcessEnv = process.env,
): string {
	if (overrideIso) {
		return normalizeIsoTimestamp(overrideIso);
	}

	const sourceDateEpoch = env.SOURCE_DATE_EPOCH?.trim();
	if (sourceDateEpoch) {
		if (!/^\d+$/.test(sourceDateEpoch)) {
			throw new Error(
				`Invalid SOURCE_DATE_EPOCH value: "${sourceDateEpoch}" (expected integer Unix seconds)`,
			);
		}
		return new Date(Number(sourceDateEpoch) * 1000).toISOString();
	}

	try {
		const gitIso = execFileSync(
			"git",
			["show", "-s", "--format=%cI", "HEAD"],
			{
				cwd: repoRoot,
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			},
		).trim();
		if (gitIso) {
			return normalizeIsoTimestamp(gitIso);
		}
	} catch {
		// Outside git repository or no commits yet; use canonical fallback.
	}

	return FALLBACK_TIMESTAMP;
}

type PnpmInvocation = {
	command: string;
	prefixArgs: string[];
};

let cachedPnpmInvocation: PnpmInvocation | null = null;

function resolvePnpmInvocation(cwd: string): PnpmInvocation {
	if (cachedPnpmInvocation) {
		return cachedPnpmInvocation;
	}

	try {
		execFileSync("pnpm", ["--version"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
		cachedPnpmInvocation = {command: "pnpm", prefixArgs: []};
		return cachedPnpmInvocation;
	} catch {
		// Fall back to corepack when pnpm is not directly on PATH.
	}

	try {
		execFileSync("corepack", ["pnpm", "--version"], {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		});
		cachedPnpmInvocation = {command: "corepack", prefixArgs: ["pnpm"]};
		return cachedPnpmInvocation;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(
			`Unable to execute pnpm (tried "pnpm" and "corepack pnpm"): ${detail}`,
			{cause: error},
		);
	}
}

function runPnpm(args: string[], cwd: string): string {
	const invocation = resolvePnpmInvocation(cwd);
	return execFileSync(
		invocation.command,
		[...invocation.prefixArgs, ...args],
		{
			cwd,
			encoding: "utf8",
			maxBuffer: 128 * 1024 * 1024,
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
}

function parseJsonCommandOutput(label: string, output: string): unknown {
	const trimmed = output.trim();
	if (!trimmed) {
		throw new Error(`${label} produced empty output.`);
	}
	try {
		return JSON.parse(trimmed) as unknown;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`${label} produced invalid JSON: ${detail}`, {
			cause: error,
		});
	}
}

// --- SPDX expression parser & policy evaluation ---

type SpdxAst =
	| {kind: "id"; value: string}
	| {kind: "and"; left: SpdxAst; right: SpdxAst}
	| {kind: "or"; left: SpdxAst; right: SpdxAst};

type Token =
	| {type: "lparen"}
	| {type: "rparen"}
	| {type: "and"}
	| {type: "or"}
	| {type: "with"}
	| {type: "id"; value: string};

const MISSING_LICENSE_VALUES = new Set([
	"",
	"UNKNOWN",
	"UNLICENSED",
	"NOASSERTION",
	"NONE",
	"CUSTOM",
	"PROPRIETARY",
]);

function tokenizeSpdx(raw: string): Token[] | null {
	const trimmed = raw.trim();
	if (!trimmed) {
		return null;
	}
	if (/^SEE LICENSE IN\b/i.test(trimmed)) {
		return null;
	}

	const tokens: Token[] = [];
	let i = 0;

	while (i < trimmed.length) {
		const ch = trimmed[i] ?? "";
		if (/\s/.test(ch)) {
			i++;
			continue;
		}
		if (ch === "(") {
			tokens.push({type: "lparen"});
			i++;
			continue;
		}
		if (ch === ")") {
			tokens.push({type: "rparen"});
			i++;
			continue;
		}
		const match = /^[A-Za-z0-9.+-]+/.exec(trimmed.slice(i));
		if (!match) {
			return null;
		}
		const word = match[0];
		i += word.length;
		if (word === "AND") {
			tokens.push({type: "and"});
		} else if (word === "OR") {
			tokens.push({type: "or"});
		} else if (word === "WITH") {
			tokens.push({type: "with"});
		} else {
			tokens.push({type: "id", value: word});
		}
	}

	return tokens.length > 0 ? tokens : null;
}

export function parseSpdxExpression(raw: string): SpdxAst | null {
	const tokens = tokenizeSpdx(raw);
	if (!tokens) {
		return null;
	}

	let pos = 0;

	function peek(): Token | undefined {
		return tokens?.[pos];
	}

	function parseOr(): SpdxAst | null {
		let left = parseAnd();
		if (!left) {
			return null;
		}
		while (peek()?.type === "or") {
			pos++;
			const right = parseAnd();
			if (!right) {
				return null;
			}
			left = {kind: "or", left, right};
		}
		return left;
	}

	function parseAnd(): SpdxAst | null {
		let left = parseAtom();
		if (!left) {
			return null;
		}
		while (peek()?.type === "and") {
			pos++;
			const right = parseAtom();
			if (!right) {
				return null;
			}
			left = {kind: "and", left, right};
		}
		return left;
	}

	function parseAtom(): SpdxAst | null {
		const tok = peek();
		if (!tok) {
			return null;
		}
		if (tok.type === "lparen") {
			pos++;
			const inner = parseOr();
			if (!inner || peek()?.type !== "rparen") {
				return null;
			}
			pos++;
			return inner;
		}
		if (tok.type === "id") {
			pos++;
			const baseId = tok.value;
			if (peek()?.type === "with") {
				pos++;
				const exceptionTok = peek();
				if (!exceptionTok || exceptionTok.type !== "id") {
					return null;
				}
				pos++;
			}
			return {kind: "id", value: baseId};
		}
		return null;
	}

	const ast = parseOr();
	if (!ast || pos !== tokens.length) {
		return null;
	}
	return ast;
}

function matchesGlobPattern(pattern: string, value: string): boolean {
	const escaped = pattern
		.replace(/[.+?^${}()|[\]\\]/g, "\\$&")
		.replace(/\*/g, ".*");
	return new RegExp(`^${escaped}$`).test(value);
}

const RISK_SEVERITY: Record<RiskClassification, number> = {
	allowed: 0,
	"allowed-attribution": 1,
	"weak-copyleft-reviewed": 2,
	"weak-copyleft-unreviewed": 3,
	unlisted: 4,
	"unknown-or-missing": 5,
	"strong-copyleft": 6,
};

export function isPolicyViolation(classification: RiskClassification): boolean {
	return (
		classification === "weak-copyleft-unreviewed" ||
		classification === "unlisted" ||
		classification === "unknown-or-missing" ||
		classification === "strong-copyleft"
	);
}

type ClauseEvaluation = {
	classification: RiskClassification;
	effectiveLicense: string;
	rationale?: string;
};

function classifySingleLicenseId(
	licenseId: string,
	packageName: string,
	scope: DependencyScope,
	policy: LicensePolicy,
): ClauseEvaluation {
	const trimmed = licenseId.trim();
	const upper = trimmed.toUpperCase();

	if (MISSING_LICENSE_VALUES.has(upper)) {
		return {
			classification: "unknown-or-missing",
			effectiveLicense: trimmed || "UNKNOWN",
		};
	}

	if (policy.allowedPermissive.includes(trimmed)) {
		return {
			classification: "allowed",
			effectiveLicense: trimmed,
		};
	}

	if (policy.allowedAttribution.includes(trimmed)) {
		return {
			classification: "allowed-attribution",
			effectiveLicense: trimmed,
		};
	}

	if (
		policy.strongCopyleftExact.includes(trimmed) ||
		policy.strongCopyleftPrefixes.some((prefix) =>
			upper.startsWith(prefix.toUpperCase()),
		)
	) {
		return {
			classification: "strong-copyleft",
			effectiveLicense: trimmed,
		};
	}

	if (
		policy.weakCopyleft.includes(trimmed) ||
		/^(?:LGPL|MPL|EPL|CDDL|CPL)-/i.test(trimmed)
	) {
		const exception = policy.reviewedWeakCopyleftPackages.find(
			(rule) =>
				rule.license === trimmed &&
				(rule.scope === "any" || rule.scope === scope) &&
				matchesGlobPattern(rule.pattern, packageName),
		);
		if (exception) {
			return {
				classification: "weak-copyleft-reviewed",
				effectiveLicense: trimmed,
				rationale: exception.rationale,
			};
		}
		return {
			classification: "weak-copyleft-unreviewed",
			effectiveLicense: trimmed,
		};
	}

	return {
		classification: "unlisted",
		effectiveLicense: trimmed,
	};
}

function evaluateAst(
	ast: SpdxAst,
	packageName: string,
	scope: DependencyScope,
	policy: LicensePolicy,
): ClauseEvaluation {
	if (ast.kind === "id") {
		return classifySingleLicenseId(ast.value, packageName, scope, policy);
	}

	const left = evaluateAst(ast.left, packageName, scope, policy);
	const right = evaluateAst(ast.right, packageName, scope, policy);

	if (ast.kind === "or") {
		return RISK_SEVERITY[left.classification] <=
			RISK_SEVERITY[right.classification]
			? left
			: right;
	}

	const strictest =
		RISK_SEVERITY[left.classification] >=
		RISK_SEVERITY[right.classification]
			? left
			: right;
	const combinedEffective =
		left.effectiveLicense === right.effectiveLicense
			? left.effectiveLicense
			: `${left.effectiveLicense} AND ${right.effectiveLicense}`;
	return {
		classification: strictest.classification,
		effectiveLicense: combinedEffective,
		...(strictest.rationale ? {rationale: strictest.rationale} : {}),
	};
}

export function evaluateLicenseExpression(
	rawLicense: string | undefined,
	packageName: string,
	scope: DependencyScope,
	policy: LicensePolicy = DEFAULT_LICENSE_POLICY,
): {
	license: string;
	classification: RiskClassification;
	effectiveLicense: string;
	violation: boolean;
	rationale?: string;
} {
	const normalized = (rawLicense ?? "").trim();
	if (!normalized || MISSING_LICENSE_VALUES.has(normalized.toUpperCase())) {
		return {
			license: normalized || "UNKNOWN",
			classification: "unknown-or-missing",
			effectiveLicense: normalized || "UNKNOWN",
			violation: true,
		};
	}

	const ast = parseSpdxExpression(normalized);
	if (!ast) {
		return {
			license: normalized,
			classification: "unknown-or-missing",
			effectiveLicense: normalized,
			violation: true,
		};
	}

	const evaluated = evaluateAst(ast, packageName, scope, policy);
	return {
		license: normalized,
		classification: evaluated.classification,
		effectiveLicense: evaluated.effectiveLicense,
		violation: isPolicyViolation(evaluated.classification),
		...(evaluated.rationale ? {rationale: evaluated.rationale} : {}),
	};
}

// --- Deterministic SBOM normalization ---

function sortCycloneDxLicenses(
	licenses: CycloneDxLicenseEntry[] | undefined,
): CycloneDxLicenseEntry[] | undefined {
	if (!licenses || licenses.length === 0) {
		return undefined;
	}
	return [...licenses].sort((a, b) =>
		compareLex(JSON.stringify(a), JSON.stringify(b)),
	);
}

function sortCycloneDxExternalRefs(
	refs: CycloneDxExternalReference[] | undefined,
): CycloneDxExternalReference[] | undefined {
	if (!refs || refs.length === 0) {
		return undefined;
	}
	return refs
		.map((ref) => ({
			...ref,
			...(ref.hashes
				? {
						hashes: [...ref.hashes].sort(
							(a, b) =>
								compareLex(a.alg, b.alg) ||
								compareLex(a.content, b.content),
						),
					}
				: {}),
		}))
		.sort((a, b) => compareLex(a.type, b.type) || compareLex(a.url, b.url));
}

function canonicalizeCycloneDxComponent(
	component: CycloneDxComponent,
): CycloneDxComponent {
	const result: CycloneDxComponent = {
		type: component.type,
		name: component.name,
		version: component.version,
		...(component.purl ? {purl: component.purl} : {}),
		"bom-ref": component["bom-ref"],
		...(component.group ? {group: component.group} : {}),
		...(component.description ? {description: component.description} : {}),
		...(component.author ? {author: component.author} : {}),
		...(component.scope ? {scope: component.scope} : {}),
	};

	const sortedLicenses = sortCycloneDxLicenses(component.licenses);
	if (sortedLicenses) {
		result.licenses = sortedLicenses;
	}

	const sortedRefs = sortCycloneDxExternalRefs(component.externalReferences);
	if (sortedRefs) {
		result.externalReferences = sortedRefs;
	}

	return result;
}

export function normalizeCycloneDx(
	storeBom: CycloneDxDocument,
	lockfileBom: CycloneDxDocument,
	timestamp: string,
): CycloneDxDocument {
	const isoTimestamp = normalizeIsoTimestamp(timestamp);
	const storeByRef = new Map<string, CycloneDxComponent>();
	for (const comp of storeBom.components) {
		storeByRef.set(comp["bom-ref"], comp);
		if (comp.purl && !storeByRef.has(comp.purl)) {
			storeByRef.set(comp.purl, comp);
		}
	}

	const componentMap = new Map<string, CycloneDxComponent>();
	for (const baseComp of lockfileBom.components) {
		const enriched =
			storeByRef.get(baseComp["bom-ref"]) ??
			(baseComp.purl ? storeByRef.get(baseComp.purl) : undefined) ??
			baseComp;
		const canonical = canonicalizeCycloneDxComponent({
			...baseComp,
			...enriched,
			"bom-ref": baseComp["bom-ref"],
		});
		componentMap.set(canonical["bom-ref"], canonical);
	}

	const sortedComponents = [...componentMap.values()].sort(
		(a, b) =>
			compareLex(a["bom-ref"], b["bom-ref"]) ||
			compareLex(a.name, b.name) ||
			compareLex(a.version, b.version),
	);

	const depGraph = new Map<string, Set<string>>();
	for (const entry of lockfileBom.dependencies) {
		let targets = depGraph.get(entry.ref);
		if (!targets) {
			targets = new Set<string>();
			depGraph.set(entry.ref, targets);
		}
		for (const dep of entry.dependsOn ?? []) {
			targets.add(dep);
		}
	}

	const sortedDependencies: CycloneDxDependency[] = [...depGraph.entries()]
		.sort(([a], [b]) => compareLex(a, b))
		.map(([ref, targets]) => {
			const sortedTargets = [...targets].sort(compareLex);
			return sortedTargets.length > 0
				? {ref, dependsOn: sortedTargets}
				: {ref};
		});

	const rootLicenses = sortCycloneDxLicenses(
		storeBom.metadata.component.licenses,
	);
	const rootRefs = sortCycloneDxExternalRefs(
		storeBom.metadata.component.externalReferences,
	);
	const rootComponent = {
		...lockfileBom.metadata.component,
		...storeBom.metadata.component,
		...(rootLicenses ? {licenses: rootLicenses} : {}),
		...(rootRefs ? {externalReferences: rootRefs} : {}),
	};

	const toolsComponents = storeBom.metadata.tools?.components
		? [...storeBom.metadata.tools.components].sort(
				(a, b) =>
					compareLex(a.name, b.name) ||
					compareLex(a.version ?? "", b.version ?? ""),
			)
		: undefined;

	const bodyWithoutSerial = {
		...(storeBom.$schema ? {$schema: storeBom.$schema} : {}),
		bomFormat: storeBom.bomFormat,
		specVersion: storeBom.specVersion,
		version: storeBom.version,
		metadata: {
			timestamp: isoTimestamp,
			...(storeBom.metadata.lifecycles
				? {lifecycles: storeBom.metadata.lifecycles}
				: {}),
			...(toolsComponents ? {tools: {components: toolsComponents}} : {}),
			component: rootComponent,
		},
		components: sortedComponents,
		dependencies: sortedDependencies,
	};

	const serialNumber = `urn:uuid:${deterministicUuidV5(JSON.stringify(bodyWithoutSerial))}`;

	return {
		...(bodyWithoutSerial.$schema
			? {$schema: bodyWithoutSerial.$schema}
			: {}),
		bomFormat: bodyWithoutSerial.bomFormat,
		specVersion: bodyWithoutSerial.specVersion,
		serialNumber,
		version: bodyWithoutSerial.version,
		metadata: bodyWithoutSerial.metadata,
		components: bodyWithoutSerial.components,
		dependencies: bodyWithoutSerial.dependencies,
	};
}

function getSpdxPurl(pkg: SpdxPackage): string | undefined {
	return pkg.externalRefs?.find((ref) => ref.referenceType === "purl")
		?.referenceLocator;
}

function sanitizeSpdxIdentifierSegment(value: string): string {
	return value
		.replace(/[^A-Za-z0-9.-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
}

function makeCanonicalSpdxId(pkg: SpdxPackage): string {
	if (pkg.SPDXID === "SPDXRef-RootPackage") {
		return "SPDXRef-RootPackage";
	}
	const purl = getSpdxPurl(pkg) ?? `${pkg.name}@${pkg.versionInfo}`;
	const digest = sha256Hex(purl).slice(0, 8);
	const base = sanitizeSpdxIdentifierSegment(
		`${pkg.name}-${pkg.versionInfo}`,
	);
	return `SPDXRef-Package-${base || "pkg"}-${digest}`;
}

function isMeaningfulSpdxValue(value: string | undefined): value is string {
	return Boolean(value && value !== "NOASSERTION" && value !== "NONE");
}

function canonicalizeSpdxPackage(
	basePkg: SpdxPackage,
	storePkg: SpdxPackage | undefined,
	spdxId: string,
): SpdxPackage {
	const merged: SpdxPackage = {
		SPDXID: spdxId,
		name: basePkg.name,
		versionInfo: basePkg.versionInfo,
		downloadLocation: isMeaningfulSpdxValue(storePkg?.downloadLocation)
			? storePkg.downloadLocation
			: basePkg.downloadLocation,
		filesAnalyzed: basePkg.filesAnalyzed,
		...((basePkg.primaryPackagePurpose ?? storePkg?.primaryPackagePurpose)
			? {
					primaryPackagePurpose:
						storePkg?.primaryPackagePurpose ??
						basePkg.primaryPackagePurpose,
				}
			: {}),
	};

	const externalRefs = storePkg?.externalRefs ?? basePkg.externalRefs;
	if (externalRefs && externalRefs.length > 0) {
		merged.externalRefs = [...externalRefs].sort(
			(a, b) =>
				compareLex(a.referenceType, b.referenceType) ||
				compareLex(a.referenceLocator, b.referenceLocator),
		);
	}

	const checksums = storePkg?.checksums ?? basePkg.checksums;
	if (checksums && checksums.length > 0) {
		merged.checksums = [...checksums].sort(
			(a, b) =>
				compareLex(a.algorithm, b.algorithm) ||
				compareLex(a.checksumValue, b.checksumValue),
		);
	}

	merged.licenseConcluded = isMeaningfulSpdxValue(storePkg?.licenseConcluded)
		? storePkg.licenseConcluded
		: (basePkg.licenseConcluded ?? "NOASSERTION");
	merged.licenseDeclared = isMeaningfulSpdxValue(storePkg?.licenseDeclared)
		? storePkg.licenseDeclared
		: (basePkg.licenseDeclared ?? "NOASSERTION");
	merged.copyrightText = isMeaningfulSpdxValue(storePkg?.copyrightText)
		? storePkg.copyrightText
		: (basePkg.copyrightText ?? "NOASSERTION");

	const homepage = storePkg?.homepage ?? basePkg.homepage;
	if (homepage) {
		merged.homepage = homepage;
	}
	const description = storePkg?.description ?? basePkg.description;
	if (description) {
		merged.description = description;
	}
	const supplier = storePkg?.supplier ?? basePkg.supplier;
	if (supplier) {
		merged.supplier = supplier;
	}

	return merged;
}

export function normalizeSpdx(
	storeBom: SpdxDocument,
	lockfileBom: SpdxDocument,
	timestamp: string,
): SpdxDocument {
	const isoTimestamp = normalizeIsoTimestamp(timestamp);
	const storeByKey = new Map<string, SpdxPackage>();
	for (const pkg of storeBom.packages) {
		const purl = getSpdxPurl(pkg);
		if (purl) {
			storeByKey.set(purl, pkg);
		}
		storeByKey.set(`${pkg.name}@${pkg.versionInfo}`, pkg);
	}

	const idRewrite = new Map<string, string>([
		["SPDXRef-DOCUMENT", "SPDXRef-DOCUMENT"],
	]);
	const packageMap = new Map<string, SpdxPackage>();

	for (const basePkg of lockfileBom.packages) {
		const newId = makeCanonicalSpdxId(basePkg);
		idRewrite.set(basePkg.SPDXID, newId);
		const purl = getSpdxPurl(basePkg);
		const storePkg =
			(purl ? storeByKey.get(purl) : undefined) ??
			storeByKey.get(`${basePkg.name}@${basePkg.versionInfo}`);
		packageMap.set(
			newId,
			canonicalizeSpdxPackage(basePkg, storePkg, newId),
		);
	}

	const sortedPackages = [...packageMap.values()].sort((a, b) => {
		if (a.SPDXID === "SPDXRef-RootPackage") {
			return -1;
		}
		if (b.SPDXID === "SPDXRef-RootPackage") {
			return 1;
		}
		return compareLex(a.SPDXID, b.SPDXID);
	});

	const relMap = new Map<string, SpdxRelationship>();
	for (const rel of lockfileBom.relationships) {
		const from = idRewrite.get(rel.spdxElementId) ?? rel.spdxElementId;
		const to =
			idRewrite.get(rel.relatedSpdxElement) ?? rel.relatedSpdxElement;
		const key = `${from}\0${rel.relationshipType}\0${to}`;
		relMap.set(key, {
			spdxElementId: from,
			relatedSpdxElement: to,
			relationshipType: rel.relationshipType,
		});
	}

	const sortedRelationships = [...relMap.values()].sort((a, b) => {
		if (
			a.relationshipType === "DESCRIBES" &&
			b.relationshipType !== "DESCRIBES"
		) {
			return -1;
		}
		if (
			b.relationshipType === "DESCRIBES" &&
			a.relationshipType !== "DESCRIBES"
		) {
			return 1;
		}
		return (
			compareLex(a.spdxElementId, b.spdxElementId) ||
			compareLex(a.relationshipType, b.relationshipType) ||
			compareLex(a.relatedSpdxElement, b.relatedSpdxElement)
		);
	});

	const rootPkg = sortedPackages.find(
		(pkg) => pkg.SPDXID === "SPDXRef-RootPackage",
	);
	const bodyWithoutNamespace = {
		spdxVersion: storeBom.spdxVersion,
		dataLicense: storeBom.dataLicense,
		SPDXID: storeBom.SPDXID,
		name: storeBom.name,
		creationInfo: {
			created: isoTimestamp,
			creators: [...storeBom.creationInfo.creators].sort(compareLex),
		},
		packages: sortedPackages,
		relationships: sortedRelationships,
	};

	const nsSlug = sanitizeSpdxIdentifierSegment(
		`${storeBom.name}-${rootPkg?.versionInfo ?? "0.0.0"}`,
	);
	const nsUuid = deterministicUuidV5(JSON.stringify(bodyWithoutNamespace));
	const documentNamespace = `https://spdx.org/spdxdocs/${nsSlug || "sbom"}-${nsUuid}`;

	return {
		spdxVersion: bodyWithoutNamespace.spdxVersion,
		dataLicense: bodyWithoutNamespace.dataLicense,
		SPDXID: bodyWithoutNamespace.SPDXID,
		name: bodyWithoutNamespace.name,
		documentNamespace,
		creationInfo: bodyWithoutNamespace.creationInfo,
		packages: bodyWithoutNamespace.packages,
		relationships: bodyWithoutNamespace.relationships,
	};
}

// --- Structural & referential schema validators ---

const UUID_URN_RE =
	/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const SPDX_ID_RE = /^SPDXRef-[A-Za-z0-9.-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateCycloneDx(doc: unknown): ValidationResult {
	const errors: string[] = [];
	if (!isRecord(doc)) {
		return {
			valid: false,
			errors: ["CycloneDX document must be a JSON object."],
		};
	}

	if (doc.bomFormat !== "CycloneDX") {
		errors.push(
			`bomFormat must be "CycloneDX", got ${JSON.stringify(doc.bomFormat)}.`,
		);
	}
	if (
		typeof doc.specVersion !== "string" ||
		!["1.5", "1.6", "1.7"].includes(doc.specVersion)
	) {
		errors.push(
			`specVersion must be one of 1.5, 1.6, 1.7; got ${JSON.stringify(doc.specVersion)}.`,
		);
	}
	if (
		typeof doc.serialNumber !== "string" ||
		!UUID_URN_RE.test(doc.serialNumber)
	) {
		errors.push(
			`serialNumber must match RFC 4122 urn:uuid format; got ${JSON.stringify(doc.serialNumber)}.`,
		);
	}
	if (
		typeof doc.version !== "number" ||
		!Number.isInteger(doc.version) ||
		doc.version < 1
	) {
		errors.push(
			`version must be a positive integer; got ${JSON.stringify(doc.version)}.`,
		);
	}

	const knownRefs = new Set<string>();
	if (!isRecord(doc.metadata)) {
		errors.push("metadata must be an object.");
	} else {
		if (
			typeof doc.metadata.timestamp !== "string" ||
			!ISO_DATE_RE.test(doc.metadata.timestamp)
		) {
			errors.push(
				`metadata.timestamp must be UTC ISO-8601; got ${JSON.stringify(doc.metadata.timestamp)}.`,
			);
		}
		if (!isRecord(doc.metadata.component)) {
			errors.push("metadata.component must be an object.");
		} else {
			if (
				typeof doc.metadata.component.name !== "string" ||
				!doc.metadata.component.name
			) {
				errors.push(
					"metadata.component.name must be a non-empty string.",
				);
			}
			if (
				typeof doc.metadata.component.type !== "string" ||
				!doc.metadata.component.type
			) {
				errors.push(
					"metadata.component.type must be a non-empty string.",
				);
			}
			if (
				typeof doc.metadata.component["bom-ref"] !== "string" ||
				!doc.metadata.component["bom-ref"]
			) {
				errors.push(
					"metadata.component.bom-ref must be a non-empty string.",
				);
			} else {
				knownRefs.add(doc.metadata.component["bom-ref"]);
			}
		}
	}

	if (!Array.isArray(doc.components)) {
		errors.push("components must be an array.");
	} else {
		for (const [index, comp] of doc.components.entries()) {
			if (!isRecord(comp)) {
				errors.push(`components[${index}] must be an object.`);
				continue;
			}
			for (const field of [
				"type",
				"name",
				"version",
				"bom-ref",
			] as const) {
				if (typeof comp[field] !== "string" || !comp[field]) {
					errors.push(
						`components[${index}].${field} must be a non-empty string.`,
					);
				}
			}
			if (typeof comp["bom-ref"] === "string" && comp["bom-ref"]) {
				if (knownRefs.has(comp["bom-ref"])) {
					errors.push(
						`Duplicate CycloneDX bom-ref: "${comp["bom-ref"]}".`,
					);
				}
				knownRefs.add(comp["bom-ref"]);
			}
		}
	}

	if (!Array.isArray(doc.dependencies)) {
		errors.push("dependencies must be an array.");
	} else {
		for (const [index, dep] of doc.dependencies.entries()) {
			if (!isRecord(dep) || typeof dep.ref !== "string" || !dep.ref) {
				errors.push(
					`dependencies[${index}].ref must be a non-empty string.`,
				);
				continue;
			}
			if (!knownRefs.has(dep.ref)) {
				errors.push(
					`dependencies[${index}].ref references unknown bom-ref "${dep.ref}".`,
				);
			}
			if (dep.dependsOn !== undefined) {
				if (!Array.isArray(dep.dependsOn)) {
					errors.push(
						`dependencies[${index}].dependsOn must be an array.`,
					);
				} else {
					for (const target of dep.dependsOn) {
						if (
							typeof target !== "string" ||
							!knownRefs.has(target)
						) {
							errors.push(
								`dependencies[${index}].dependsOn references unknown bom-ref ${JSON.stringify(target)}.`,
							);
						}
					}
				}
			}
		}
	}

	return {valid: errors.length === 0, errors};
}

export function validateSpdx(doc: unknown): ValidationResult {
	const errors: string[] = [];
	if (!isRecord(doc)) {
		return {valid: false, errors: ["SPDX document must be a JSON object."]};
	}

	if (doc.spdxVersion !== "SPDX-2.3") {
		errors.push(
			`spdxVersion must be "SPDX-2.3", got ${JSON.stringify(doc.spdxVersion)}.`,
		);
	}
	if (doc.dataLicense !== "CC0-1.0") {
		errors.push(
			`dataLicense must be "CC0-1.0", got ${JSON.stringify(doc.dataLicense)}.`,
		);
	}
	if (doc.SPDXID !== "SPDXRef-DOCUMENT") {
		errors.push(
			`SPDXID must be "SPDXRef-DOCUMENT", got ${JSON.stringify(doc.SPDXID)}.`,
		);
	}
	if (typeof doc.name !== "string" || !doc.name) {
		errors.push("name must be a non-empty string.");
	}
	if (
		typeof doc.documentNamespace !== "string" ||
		!/^https?:\/\/\S+$/.test(doc.documentNamespace)
	) {
		errors.push(
			`documentNamespace must be a valid HTTP(S) URI; got ${JSON.stringify(doc.documentNamespace)}.`,
		);
	}

	if (!isRecord(doc.creationInfo)) {
		errors.push("creationInfo must be an object.");
	} else {
		if (
			typeof doc.creationInfo.created !== "string" ||
			!ISO_DATE_RE.test(doc.creationInfo.created)
		) {
			errors.push(
				`creationInfo.created must be UTC ISO-8601; got ${JSON.stringify(doc.creationInfo.created)}.`,
			);
		}
		if (
			!Array.isArray(doc.creationInfo.creators) ||
			doc.creationInfo.creators.length === 0
		) {
			errors.push("creationInfo.creators must be a non-empty array.");
		}
	}

	const knownIds = new Set<string>(["SPDXRef-DOCUMENT"]);
	if (!Array.isArray(doc.packages) || doc.packages.length === 0) {
		errors.push("packages must be a non-empty array.");
	} else {
		for (const [index, pkg] of doc.packages.entries()) {
			if (!isRecord(pkg)) {
				errors.push(`packages[${index}] must be an object.`);
				continue;
			}
			if (
				typeof pkg.SPDXID !== "string" ||
				!SPDX_ID_RE.test(pkg.SPDXID)
			) {
				errors.push(
					`packages[${index}].SPDXID is invalid: ${JSON.stringify(pkg.SPDXID)}.`,
				);
			} else if (knownIds.has(pkg.SPDXID)) {
				errors.push(`Duplicate SPDXID: "${pkg.SPDXID}".`);
			} else {
				knownIds.add(pkg.SPDXID);
			}
			for (const field of [
				"name",
				"versionInfo",
				"downloadLocation",
			] as const) {
				if (typeof pkg[field] !== "string" || !pkg[field]) {
					errors.push(
						`packages[${index}].${field} must be a non-empty string.`,
					);
				}
			}
			if (typeof pkg.filesAnalyzed !== "boolean") {
				errors.push(
					`packages[${index}].filesAnalyzed must be a boolean.`,
				);
			}
		}
	}

	if (!Array.isArray(doc.relationships) || doc.relationships.length === 0) {
		errors.push("relationships must be a non-empty array.");
	} else {
		let hasDescribes = false;
		for (const [index, rel] of doc.relationships.entries()) {
			if (!isRecord(rel)) {
				errors.push(`relationships[${index}] must be an object.`);
				continue;
			}
			if (
				typeof rel.spdxElementId !== "string" ||
				!knownIds.has(rel.spdxElementId)
			) {
				errors.push(
					`relationships[${index}].spdxElementId references unknown SPDXID ${JSON.stringify(rel.spdxElementId)}.`,
				);
			}
			if (
				typeof rel.relatedSpdxElement !== "string" ||
				!knownIds.has(rel.relatedSpdxElement)
			) {
				errors.push(
					`relationships[${index}].relatedSpdxElement references unknown SPDXID ${JSON.stringify(rel.relatedSpdxElement)}.`,
				);
			}
			if (
				typeof rel.relationshipType !== "string" ||
				!rel.relationshipType
			) {
				errors.push(
					`relationships[${index}].relationshipType must be a non-empty string.`,
				);
			}
			if (
				rel.spdxElementId === "SPDXRef-DOCUMENT" &&
				rel.relationshipType === "DESCRIBES"
			) {
				hasDescribes = true;
			}
		}
		if (!hasDescribes) {
			errors.push(
				'relationships must include a "DESCRIBES" entry from "SPDXRef-DOCUMENT".',
			);
		}
	}

	return {valid: errors.length === 0, errors};
}

// --- License & risk inventory ---

function flattenPnpmLicenses(
	raw: PnpmLicensesJson,
): Map<
	string,
	{name: string; version: string; license: string; homepage?: string}
> {
	const result = new Map<
		string,
		{name: string; version: string; license: string; homepage?: string}
	>();
	for (const [licenseKey, entries] of Object.entries(raw)) {
		for (const entry of entries) {
			const license =
				(entry.license ?? licenseKey ?? "").trim() || "UNKNOWN";
			for (const version of entry.versions) {
				const key = `${entry.name}@${version}`;
				const existing = result.get(key);
				if (!existing) {
					result.set(key, {
						name: entry.name,
						version,
						license,
						...(entry.homepage ? {homepage: entry.homepage} : {}),
					});
				}
			}
		}
	}
	return result;
}

function countByLicense(
	packages: EvaluatedPackageLicense[],
): LicenseCountEntry[] {
	const counts = new Map<string, number>();
	for (const pkg of packages) {
		counts.set(pkg.license, (counts.get(pkg.license) ?? 0) + 1);
	}
	return [...counts.entries()]
		.map(([license, count]) => ({license, count}))
		.sort((a, b) => b.count - a.count || compareLex(a.license, b.license));
}

function getCycloneDxFullName(component: CycloneDxComponent): string {
	return component.group
		? `${component.group}/${component.name}`
		: component.name;
}

export function buildLicenseReport(params: {
	timestamp: string;
	pnpmVersion: string;
	prodLicenses: PnpmLicensesJson;
	devLicenses: PnpmLicensesJson;
	allLicenses: PnpmLicensesJson;
	fullCycloneDx: CycloneDxDocument;
	prodCycloneDx: CycloneDxDocument;
	policy?: LicensePolicy;
}): LicenseReport {
	const policy = params.policy ?? DEFAULT_LICENSE_POLICY;
	const prodMap = flattenPnpmLicenses(params.prodLicenses);
	const devMap = flattenPnpmLicenses(params.devLicenses);
	const allMap = flattenPnpmLicenses(params.allLicenses);

	const combinedMap = new Map<
		string,
		{
			name: string;
			version: string;
			scope: DependencyScope;
			license: string;
			homepage?: string;
		}
	>();

	for (const [key, item] of prodMap.entries()) {
		combinedMap.set(key, {...item, scope: "prod"});
	}
	for (const [key, item] of devMap.entries()) {
		if (!combinedMap.has(key)) {
			combinedMap.set(key, {...item, scope: "dev"});
		}
	}
	for (const [key, item] of allMap.entries()) {
		if (!combinedMap.has(key)) {
			combinedMap.set(key, {...item, scope: "dev"});
		}
	}

	const packages: EvaluatedPackageLicense[] = [...combinedMap.values()]
		.map((item) => {
			const evaluated = evaluateLicenseExpression(
				item.license,
				item.name,
				item.scope,
				policy,
			);
			return {
				name: item.name,
				version: item.version,
				scope: item.scope,
				license: evaluated.license,
				classification: evaluated.classification,
				effectiveLicense: evaluated.effectiveLicense,
				violation: evaluated.violation,
				...(evaluated.rationale
					? {rationale: evaluated.rationale}
					: {}),
				...(item.homepage ? {homepage: item.homepage} : {}),
			};
		})
		.sort(
			(a, b) =>
				compareLex(a.scope, b.scope) ||
				compareLex(a.name, b.name) ||
				compareLex(a.version, b.version),
		);

	const installedKeys = new Set(
		packages.map((p) => `${p.name}@${p.version}`),
	);
	const prodPurls = new Set(
		params.prodCycloneDx.components
			.map((c) => c.purl)
			.filter((purl): purl is string => Boolean(purl)),
	);

	const uninstalledPlatformOptional: UninstalledOptionalPackage[] = [];
	for (const component of params.fullCycloneDx.components) {
		const fullName = getCycloneDxFullName(component);
		const key = `${fullName}@${component.version}`;
		if (
			!installedKeys.has(key) &&
			(!component.licenses || component.licenses.length === 0)
		) {
			uninstalledPlatformOptional.push({
				name: fullName,
				version: component.version,
				purl: component.purl ?? component["bom-ref"],
				scope:
					component.purl && prodPurls.has(component.purl)
						? "prod"
						: "dev",
			});
		}
	}
	uninstalledPlatformOptional.sort(
		(a, b) =>
			compareLex(a.scope, b.scope) ||
			compareLex(a.name, b.name) ||
			compareLex(a.version, b.version),
	);

	const prodPackages = packages.filter((p) => p.scope === "prod");
	const devOnlyPackages = packages.filter((p) => p.scope === "dev");

	const violations = packages.filter((p) => p.violation);
	const reviewedWeakCopyleft = packages.filter(
		(p) => p.classification === "weak-copyleft-reviewed",
	);
	const attributionNotices = packages.filter(
		(p) => p.classification === "allowed-attribution",
	);

	const uniqueAll = countByLicense(packages);
	const uniqueProd = countByLicense(prodPackages);
	const uniqueDevOnly = countByLicense(devOnlyPackages);

	return {
		schemaVersion: 1,
		timestamp: normalizeIsoTimestamp(params.timestamp),
		pnpmVersion: params.pnpmVersion,
		passed: violations.length === 0,
		counts: {
			installedTotal: packages.length,
			installedProd: prodPackages.length,
			installedDevOnly: devOnlyPackages.length,
			sbomFullComponents: params.fullCycloneDx.components.length,
			sbomProdComponents: params.prodCycloneDx.components.length,
			uniqueLicensesAll: uniqueAll.length,
			uniqueLicensesProd: uniqueProd.length,
			uniqueLicensesDevOnly: uniqueDevOnly.length,
			violations: violations.length,
			reviewedWeakCopyleft: reviewedWeakCopyleft.length,
			attributionNotices: attributionNotices.length,
			uninstalledPlatformOptional: uninstalledPlatformOptional.length,
		},
		uniqueLicenses: {
			all: uniqueAll,
			prod: uniqueProd,
			devOnly: uniqueDevOnly,
		},
		flagged: {
			violations,
			reviewedWeakCopyleft,
			attributionNotices,
			uninstalledPlatformOptional,
		},
		policy,
		packages,
	};
}

function escapeMdCell(value: string): string {
	return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderLicenseReportMarkdown(report: LicenseReport): string {
	const lines: string[] = [];

	lines.push("# Dependency & License Inventory Report");
	lines.push("");
	lines.push(
		`- **Policy status:** ${report.passed ? "PASS" : `FAIL (${report.counts.violations} violation${report.counts.violations === 1 ? "" : "s"})`}`,
	);
	lines.push(`- **Timestamp:** \`${report.timestamp}\``);
	lines.push(`- **Package manager:** \`pnpm@${report.pnpmVersion}\``);
	lines.push("");
	lines.push("## Executive Summary");
	lines.push("");
	lines.push("| Metric | Count |");
	lines.push("| --- | ---: |");
	lines.push(
		`| Installed dependencies (total) | ${report.counts.installedTotal} |`,
	);
	lines.push(
		`| Production dependencies (\`--prod\`) | ${report.counts.installedProd} |`,
	);
	lines.push(`| Dev-only dependencies | ${report.counts.installedDevOnly} |`);
	lines.push(
		`| CycloneDX full lockfile components | ${report.counts.sbomFullComponents} |`,
	);
	lines.push(
		`| CycloneDX production lockfile components | ${report.counts.sbomProdComponents} |`,
	);
	lines.push(
		`| Unique SPDX license expressions (all / prod / dev-only) | ${report.counts.uniqueLicensesAll} / ${report.counts.uniqueLicensesProd} / ${report.counts.uniqueLicensesDevOnly} |`,
	);
	lines.push(
		`| Policy violations (strong copyleft / unreviewed / unknown) | ${report.counts.violations} |`,
	);
	lines.push(
		`| Reviewed weak-copyleft dependencies | ${report.counts.reviewedWeakCopyleft} |`,
	);
	lines.push(
		`| Attribution-notice dependencies (CC-BY) | ${report.counts.attributionNotices} |`,
	);
	lines.push(
		`| Uninstalled platform-optional lockfile entries | ${report.counts.uninstalledPlatformOptional} |`,
	);
	lines.push("");

	lines.push("## Policy Findings");
	lines.push("");
	lines.push("### Violations");
	lines.push("");
	if (report.flagged.violations.length === 0) {
		lines.push(
			"None. Zero strong-copyleft, unreviewed weak-copyleft, unknown, or missing licenses were detected among installed dependencies.",
		);
	} else {
		lines.push("| Scope | Package | Version | License | Classification |");
		lines.push("| --- | --- | --- | --- | --- |");
		for (const item of report.flagged.violations) {
			lines.push(
				`| ${item.scope} | \`${escapeMdCell(item.name)}\` | \`${escapeMdCell(item.version)}\` | \`${escapeMdCell(item.license)}\` | \`${item.classification}\` |`,
			);
		}
	}
	lines.push("");

	lines.push("### Reviewed Weak-Copyleft Dependencies");
	lines.push("");
	if (report.flagged.reviewedWeakCopyleft.length === 0) {
		lines.push("None.");
	} else {
		lines.push("| Scope | Package | Version | License | Rationale |");
		lines.push("| --- | --- | --- | --- | --- |");
		for (const item of report.flagged.reviewedWeakCopyleft) {
			lines.push(
				`| ${item.scope} | \`${escapeMdCell(item.name)}\` | \`${escapeMdCell(item.version)}\` | \`${escapeMdCell(item.license)}\` | ${escapeMdCell(item.rationale ?? "")} |`,
			);
		}
	}
	lines.push("");

	lines.push("### Attribution-Notice Dependencies");
	lines.push("");
	if (report.flagged.attributionNotices.length === 0) {
		lines.push("None.");
	} else {
		lines.push("| Scope | Package | Version | License |");
		lines.push("| --- | --- | --- | --- |");
		for (const item of report.flagged.attributionNotices) {
			lines.push(
				`| ${item.scope} | \`${escapeMdCell(item.name)}\` | \`${escapeMdCell(item.version)}\` | \`${escapeMdCell(item.license)}\` |`,
			);
		}
	}
	lines.push("");

	lines.push("## License Distribution");
	lines.push("");
	lines.push("### Production Dependencies (`--prod`)");
	lines.push("");
	if (report.uniqueLicenses.prod.length === 0) {
		lines.push("None.");
	} else {
		lines.push("| Declared License | Packages |");
		lines.push("| --- | ---: |");
		for (const entry of report.uniqueLicenses.prod) {
			lines.push(
				`| \`${escapeMdCell(entry.license)}\` | ${entry.count} |`,
			);
		}
	}
	lines.push("");

	lines.push("### Dev-Only Dependencies");
	lines.push("");
	if (report.uniqueLicenses.devOnly.length === 0) {
		lines.push("None.");
	} else {
		lines.push("| Declared License | Packages |");
		lines.push("| --- | ---: |");
		for (const entry of report.uniqueLicenses.devOnly) {
			lines.push(
				`| \`${escapeMdCell(entry.license)}\` | ${entry.count} |`,
			);
		}
	}
	lines.push("");

	lines.push("## Uninstalled Platform-Optional Lockfile Entries");
	lines.push("");
	if (report.flagged.uninstalledPlatformOptional.length === 0) {
		lines.push(
			"All lockfile components have license metadata available in the local store.",
		);
	} else {
		lines.push(
			`${report.flagged.uninstalledPlatformOptional.length} lockfile component(s) are optional platform-specific binaries for other OS/CPU targets that pnpm does not download into the host store on this runner. Their component identity and SHA-512 distribution hashes remain recorded in \`bom.cdx.json\` and \`bom.spdx.json\`; no license is inferred when package metadata is absent from the store.`,
		);
	}
	lines.push("");

	lines.push("## Pinned License Policy");
	lines.push("");
	lines.push(
		`- **Allowed permissive:** ${report.policy.allowedPermissive.map((id) => `\`${id}\``).join(", ")}`,
	);
	lines.push(
		`- **Allowed attribution:** ${report.policy.allowedAttribution.map((id) => `\`${id}\``).join(", ")}`,
	);
	lines.push(
		`- **Weak copyleft (flagged; fails unless explicitly allowlisted):** ${report.policy.weakCopyleft.map((id) => `\`${id}\``).join(", ")}`,
	);
	lines.push(
		`- **Denied strong-copyleft prefixes:** ${report.policy.strongCopyleftPrefixes.map((id) => `\`${id}*\``).join(", ")} (plus ${report.policy.strongCopyleftExact.map((id) => `\`${id}\``).join(", ")})`,
	);
	lines.push("");
	lines.push(
		"> Engineering inventory generated directly from `pnpm-lock.yaml` and installed package metadata via native `pnpm sbom` and `pnpm licenses list --json`. This report is not legal advice; see `docs/LICENSING.md` and `REUSE.toml` for repository-level notices.",
	);
	lines.push("");

	return lines.join("\n");
}

// --- Generation & verification orchestration ---

export type GenerateOptions = {
	repoRoot?: string;
	outDir?: string;
	timestamp?: string;
	policy?: LicensePolicy;
};

export type GenerateResult = {
	outDir: string;
	manifest: ArtifactManifest;
	report: LicenseReport;
};

export function generateSbomInventory(
	options: GenerateOptions = {},
): GenerateResult {
	const repoRoot = options.repoRoot ?? ROOT;
	const outDir = options.outDir ?? DEFAULT_OUT_DIR;
	const timestamp = resolveDeterministicTimestamp(
		repoRoot,
		options.timestamp,
	);
	const pnpmVersion = runPnpm(["--version"], repoRoot).trim();

	const fullCdxStore = parseJsonCommandOutput(
		"pnpm sbom --sbom-format cyclonedx",
		runPnpm(["sbom", "--sbom-format", "cyclonedx"], repoRoot),
	) as CycloneDxDocument;
	const fullCdxLock = parseJsonCommandOutput(
		"pnpm sbom --sbom-format cyclonedx --lockfile-only",
		runPnpm(
			["sbom", "--sbom-format", "cyclonedx", "--lockfile-only"],
			repoRoot,
		),
	) as CycloneDxDocument;

	const prodCdxStore = parseJsonCommandOutput(
		"pnpm sbom --sbom-format cyclonedx --prod",
		runPnpm(["sbom", "--sbom-format", "cyclonedx", "--prod"], repoRoot),
	) as CycloneDxDocument;
	const prodCdxLock = parseJsonCommandOutput(
		"pnpm sbom --sbom-format cyclonedx --prod --lockfile-only",
		runPnpm(
			["sbom", "--sbom-format", "cyclonedx", "--prod", "--lockfile-only"],
			repoRoot,
		),
	) as CycloneDxDocument;

	const fullSpdxStore = parseJsonCommandOutput(
		"pnpm sbom --sbom-format spdx",
		runPnpm(["sbom", "--sbom-format", "spdx"], repoRoot),
	) as SpdxDocument;
	const fullSpdxLock = parseJsonCommandOutput(
		"pnpm sbom --sbom-format spdx --lockfile-only",
		runPnpm(["sbom", "--sbom-format", "spdx", "--lockfile-only"], repoRoot),
	) as SpdxDocument;

	const prodSpdxStore = parseJsonCommandOutput(
		"pnpm sbom --sbom-format spdx --prod",
		runPnpm(["sbom", "--sbom-format", "spdx", "--prod"], repoRoot),
	) as SpdxDocument;
	const prodSpdxLock = parseJsonCommandOutput(
		"pnpm sbom --sbom-format spdx --prod --lockfile-only",
		runPnpm(
			["sbom", "--sbom-format", "spdx", "--prod", "--lockfile-only"],
			repoRoot,
		),
	) as SpdxDocument;

	const prodLicenses = parseJsonCommandOutput(
		"pnpm licenses list --json --prod",
		runPnpm(["licenses", "list", "--json", "--prod"], repoRoot),
	) as PnpmLicensesJson;
	const devLicenses = parseJsonCommandOutput(
		"pnpm licenses list --json --dev",
		runPnpm(["licenses", "list", "--json", "--dev"], repoRoot),
	) as PnpmLicensesJson;
	const allLicenses = parseJsonCommandOutput(
		"pnpm licenses list --json",
		runPnpm(["licenses", "list", "--json"], repoRoot),
	) as PnpmLicensesJson;

	const bomCdx = normalizeCycloneDx(fullCdxStore, fullCdxLock, timestamp);
	const bomProdCdx = normalizeCycloneDx(prodCdxStore, prodCdxLock, timestamp);
	const bomSpdx = normalizeSpdx(fullSpdxStore, fullSpdxLock, timestamp);
	const bomProdSpdx = normalizeSpdx(prodSpdxStore, prodSpdxLock, timestamp);

	for (const [name, result] of [
		["bom.cdx.json", validateCycloneDx(bomCdx)],
		["bom.prod.cdx.json", validateCycloneDx(bomProdCdx)],
		["bom.spdx.json", validateSpdx(bomSpdx)],
		["bom.prod.spdx.json", validateSpdx(bomProdSpdx)],
	] as const) {
		if (!result.valid) {
			throw new Error(
				`Generated ${name} failed schema validation:\n- ${result.errors.join("\n- ")}`,
			);
		}
	}

	const report = buildLicenseReport({
		timestamp,
		pnpmVersion,
		prodLicenses,
		devLicenses,
		allLicenses,
		fullCycloneDx: bomCdx,
		prodCycloneDx: bomProdCdx,
		policy: options.policy,
	});
	const reportMd = renderLicenseReportMarkdown(report);

	const payloads: Record<(typeof SBOM_ARTIFACT_FILES)[number], string> = {
		"bom.cdx.json": `${JSON.stringify(bomCdx, null, 2)}\n`,
		"bom.spdx.json": `${JSON.stringify(bomSpdx, null, 2)}\n`,
		"bom.prod.cdx.json": `${JSON.stringify(bomProdCdx, null, 2)}\n`,
		"bom.prod.spdx.json": `${JSON.stringify(bomProdSpdx, null, 2)}\n`,
		"license-report.json": `${JSON.stringify(report, null, 2)}\n`,
		"license-report.md": reportMd,
	};

	mkdirSync(outDir, {recursive: true});

	const manifestFiles: ArtifactManifestEntry[] = [];
	for (const file of SBOM_ARTIFACT_FILES) {
		const content = payloads[file];
		writeFileSync(path.join(outDir, file), content, "utf8");
		manifestFiles.push({
			file,
			bytes: Buffer.byteLength(content, "utf8"),
			sha256: sha256Hex(content),
		});
	}

	const manifest: ArtifactManifest = {
		schemaVersion: 1,
		timestamp,
		pnpmVersion,
		cyclonedxSpecVersion: bomCdx.specVersion,
		spdxVersion: bomSpdx.spdxVersion,
		files: manifestFiles,
	};
	writeFileSync(
		path.join(outDir, "manifest.json"),
		`${JSON.stringify(manifest, null, 2)}\n`,
		"utf8",
	);

	return {outDir, manifest, report};
}

export function verifyArtifactDirectory(
	outDir: string,
	policy: LicensePolicy = DEFAULT_LICENSE_POLICY,
): {
	ok: boolean;
	errors: string[];
	report?: LicenseReport;
} {
	const errors: string[] = [];
	const manifestPath = path.join(outDir, "manifest.json");
	if (!existsSync(manifestPath)) {
		return {
			ok: false,
			errors: [`Missing manifest.json in ${outDir}`],
		};
	}

	let manifest: ArtifactManifest;
	try {
		manifest = JSON.parse(
			readFileSync(manifestPath, "utf8"),
		) as ArtifactManifest;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		return {ok: false, errors: [`Invalid manifest.json: ${detail}`]};
	}

	if (!Array.isArray(manifest.files)) {
		return {ok: false, errors: ["manifest.json missing files array."]};
	}

	const manifestByFile = new Map(
		manifest.files.map((entry) => [entry.file, entry]),
	);
	for (const requiredFile of SBOM_ARTIFACT_FILES) {
		const filePath = path.join(outDir, requiredFile);
		const manifestEntry = manifestByFile.get(requiredFile);
		if (!manifestEntry) {
			errors.push(`manifest.json is missing entry for ${requiredFile}.`);
			continue;
		}
		if (!existsSync(filePath)) {
			errors.push(`Missing artifact file: ${requiredFile}.`);
			continue;
		}
		const content = readFileSync(filePath, "utf8");
		const actualBytes = Buffer.byteLength(content, "utf8");
		const actualSha = sha256Hex(content);
		if (actualBytes !== manifestEntry.bytes) {
			errors.push(
				`Size mismatch for ${requiredFile}: manifest=${manifestEntry.bytes}, actual=${actualBytes}.`,
			);
		}
		if (actualSha !== manifestEntry.sha256) {
			errors.push(
				`SHA-256 mismatch for ${requiredFile}: manifest=${manifestEntry.sha256}, actual=${actualSha}.`,
			);
		}
	}

	for (const cdxFile of ["bom.cdx.json", "bom.prod.cdx.json"] as const) {
		const filePath = path.join(outDir, cdxFile);
		if (!existsSync(filePath)) {
			continue;
		}
		try {
			const parsed = JSON.parse(
				readFileSync(filePath, "utf8"),
			) as unknown;
			const validation = validateCycloneDx(parsed);
			if (!validation.valid) {
				for (const err of validation.errors) {
					errors.push(`${cdxFile}: ${err}`);
				}
			}
		} catch (error) {
			const detail =
				error instanceof Error ? error.message : String(error);
			errors.push(`${cdxFile}: invalid JSON (${detail}).`);
		}
	}

	for (const spdxFile of ["bom.spdx.json", "bom.prod.spdx.json"] as const) {
		const filePath = path.join(outDir, spdxFile);
		if (!existsSync(filePath)) {
			continue;
		}
		try {
			const parsed = JSON.parse(
				readFileSync(filePath, "utf8"),
			) as unknown;
			const validation = validateSpdx(parsed);
			if (!validation.valid) {
				for (const err of validation.errors) {
					errors.push(`${spdxFile}: ${err}`);
				}
			}
		} catch (error) {
			const detail =
				error instanceof Error ? error.message : String(error);
			errors.push(`${spdxFile}: invalid JSON (${detail}).`);
		}
	}

	let report: LicenseReport | undefined;
	const reportPath = path.join(outDir, "license-report.json");
	if (existsSync(reportPath)) {
		try {
			report = JSON.parse(
				readFileSync(reportPath, "utf8"),
			) as LicenseReport;
			if (!Array.isArray(report.packages)) {
				errors.push("license-report.json: packages must be an array.");
			} else {
				for (const pkg of report.packages) {
					const reeval = evaluateLicenseExpression(
						pkg.license,
						pkg.name,
						pkg.scope,
						policy,
					);
					if (reeval.violation) {
						errors.push(
							`License policy violation [${pkg.scope}]: ${pkg.name}@${pkg.version} (${pkg.license}) -> ${reeval.classification}`,
						);
					}
				}
			}
		} catch (error) {
			const detail =
				error instanceof Error ? error.message : String(error);
			errors.push(`license-report.json: invalid JSON (${detail}).`);
		}
	}

	return {ok: errors.length === 0, errors, report};
}

function compareArtifactDirs(dirA: string, dirB: string): string[] {
	const diffs: string[] = [];
	const allFiles = [...SBOM_ARTIFACT_FILES, "manifest.json"] as const;
	for (const file of allFiles) {
		const contentA = readFileSync(path.join(dirA, file), "utf8");
		const contentB = readFileSync(path.join(dirB, file), "utf8");
		if (contentA !== contentB) {
			diffs.push(
				`Non-deterministic output in ${file} (sha256 ${sha256Hex(contentA)} !== ${sha256Hex(contentB)}).`,
			);
		}
	}
	return diffs;
}

// --- CLI ---

type CliArgs = {
	command: "generate" | "check";
	outDir: string;
	existing: boolean;
	verifyDeterminism: boolean;
	failOnPolicy: boolean;
	timestamp?: string;
};

function parseCliArgs(argv: string[]): CliArgs {
	const positional: string[] = [];
	let outDir = DEFAULT_OUT_DIR;
	let existing = false;
	let verifyDeterminism = false;
	let failOnPolicy = false;
	let timestamp: string | undefined;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i] ?? "";
		if (arg === "--") {
			continue;
		}
		if (arg === "--out") {
			const next = argv[++i];
			if (!next) {
				throw new Error("--out requires a directory path.");
			}
			outDir = path.resolve(next);
			continue;
		}
		if (arg === "--timestamp") {
			const next = argv[++i];
			if (!next) {
				throw new Error("--timestamp requires an ISO-8601 timestamp.");
			}
			timestamp = next;
			continue;
		}
		if (arg === "--existing") {
			existing = true;
			continue;
		}
		if (arg === "--verify-determinism") {
			verifyDeterminism = true;
			continue;
		}
		if (arg === "--fail-on-policy") {
			failOnPolicy = true;
			continue;
		}
		if (arg.startsWith("-")) {
			throw new Error(`Unknown option: ${arg}`);
		}
		positional.push(arg);
	}

	const command = positional[0] ?? "generate";
	if (command !== "generate" && command !== "check") {
		throw new Error(
			`Unknown command "${command}". Usage: node scripts/sbom-inventory.mts <generate|check> [--out <dir>] [--existing] [--verify-determinism] [--timestamp <iso>]`,
		);
	}

	return {
		command,
		outDir,
		existing,
		verifyDeterminism,
		failOnPolicy,
		timestamp,
	};
}

function printSummary(outDir: string, report: LicenseReport): void {
	const relOut = path.relative(ROOT, outDir) || ".";
	console.log(`SBOM & license inventory (${relOut}):`);
	console.log(
		`  Installed: ${report.counts.installedTotal} total (${report.counts.installedProd} prod, ${report.counts.installedDevOnly} dev-only)`,
	);
	console.log(
		`  SBOM lockfile components: ${report.counts.sbomFullComponents} full / ${report.counts.sbomProdComponents} prod`,
	);
	console.log(
		`  Unique licenses: ${report.counts.uniqueLicensesAll} all / ${report.counts.uniqueLicensesProd} prod / ${report.counts.uniqueLicensesDevOnly} dev-only`,
	);
	console.log(
		`  Findings: ${report.counts.violations} violation(s), ${report.counts.reviewedWeakCopyleft} reviewed weak-copyleft, ${report.counts.attributionNotices} attribution, ${report.counts.uninstalledPlatformOptional} uninstalled platform-optional`,
	);
	console.log(`  Policy status: ${report.passed ? "PASS" : "FAIL"}`);
}

function main(): void {
	const args = parseCliArgs(process.argv.slice(2));

	if (args.command === "generate") {
		const {outDir, report} = generateSbomInventory({
			outDir: args.outDir,
			timestamp: args.timestamp,
		});
		printSummary(outDir, report);
		if (args.failOnPolicy && !report.passed) {
			process.exitCode = 1;
		}
		return;
	}

	let effectiveTimestamp = args.timestamp;
	if (!args.existing) {
		const generated = generateSbomInventory({
			outDir: args.outDir,
			timestamp: args.timestamp,
		});
		effectiveTimestamp = generated.manifest.timestamp;
	} else {
		const manifestPath = path.join(args.outDir, "manifest.json");
		if (existsSync(manifestPath) && !effectiveTimestamp) {
			const manifest = JSON.parse(
				readFileSync(manifestPath, "utf8"),
			) as ArtifactManifest;
			effectiveTimestamp = manifest.timestamp;
		}
	}

	const verification = verifyArtifactDirectory(args.outDir);
	const errors = [...verification.errors];

	if (args.verifyDeterminism && errors.length === 0) {
		const tempDir = mkdtempSync(path.join(tmpdir(), "mapsight-sbom-det-"));
		try {
			generateSbomInventory({
				outDir: tempDir,
				timestamp: effectiveTimestamp,
			});
			errors.push(...compareArtifactDirs(args.outDir, tempDir));
		} finally {
			rmSync(tempDir, {recursive: true, force: true});
		}
	}

	if (verification.report) {
		printSummary(args.outDir, verification.report);
	}

	if (errors.length > 0) {
		console.error("\nSBOM check failed:");
		for (const err of errors) {
			console.error(`- ${err}`);
		}
		process.exitCode = 1;
		return;
	}

	console.log(
		args.verifyDeterminism
			? "SBOM check passed (schema, manifest integrity, license policy, and byte-for-byte determinism verified)."
			: "SBOM check passed (schema, manifest integrity, and license policy verified).",
	);
}

const isDirectRun =
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
	try {
		main();
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`sbom-inventory error: ${message}`);
		process.exitCode = 1;
	}
}
