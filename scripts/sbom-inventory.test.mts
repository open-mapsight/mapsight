import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {after, before, describe, it} from "node:test";
import {fileURLToPath} from "node:url";

import {
	type ArtifactManifest,
	type CycloneDxDocument,
	DEFAULT_LICENSE_POLICY,
	type PnpmLicensesJson,
	type SpdxDocument,
	buildLicenseReport,
	deterministicUuidV5,
	evaluateLicenseExpression,
	normalizeCycloneDx,
	normalizeSpdx,
	parseSpdxExpression,
	renderLicenseReportMarkdown,
	resolveDeterministicTimestamp,
	validateCycloneDx,
	validateSpdx,
	verifyArtifactDirectory,
} from "./sbom-inventory.mts";

const SCRIPT_PATH = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"sbom-inventory.mts",
);

const FIXED_TIMESTAMP = "2027-01-02T12:00:00.000Z";

function makeSyntheticCdxPair(): {
	storeA: CycloneDxDocument;
	storeB: CycloneDxDocument;
	lock: CycloneDxDocument;
} {
	const compAlpha = {
		type: "library",
		name: "alpha",
		version: "1.0.0",
		purl: "pkg:npm/alpha@1.0.0",
		"bom-ref": "pkg:npm/alpha@1.0.0",
		description: "Alpha helper",
		licenses: [{license: {id: "MIT"}}],
		externalReferences: [
			{type: "website", url: "https://example.org/alpha"},
			{
				type: "distribution",
				url: "https://registry.npmjs.org/alpha/-/alpha-1.0.0.tgz",
				hashes: [{alg: "SHA-512", content: "aaaa"}],
			},
		],
	};
	const compBeta = {
		type: "library",
		name: "beta",
		version: "2.3.4",
		group: "@scope",
		purl: "pkg:npm/%40scope/beta@2.3.4",
		"bom-ref": "pkg:npm/%40scope/beta@2.3.4",
		licenses: [{expression: "(MIT OR Apache-2.0)"}],
	};
	const compOptional = {
		type: "library",
		name: "native-win32-x64",
		version: "1.0.0",
		purl: "pkg:npm/native-win32-x64@1.0.0",
		"bom-ref": "pkg:npm/native-win32-x64@1.0.0",
	};

	const baseMeta = {
		lifecycles: [{phase: "build"}],
		tools: {
			components: [
				{type: "application", name: "pnpm", version: "11.1.2"},
			],
		},
		component: {
			type: "library",
			name: "root",
			version: "0.0.0",
			group: "@mapsight",
			purl: "pkg:npm/%40mapsight/root@0.0.0",
			"bom-ref": "pkg:npm/%40mapsight/root@0.0.0",
			licenses: [{license: {id: "MIT"}}],
		},
	};

	const lock: CycloneDxDocument = {
		$schema: "http://cyclonedx.org/schema/bom-1.7.schema.json",
		bomFormat: "CycloneDX",
		specVersion: "1.7",
		serialNumber: "urn:uuid:11111111-1111-4111-8111-111111111111",
		version: 1,
		metadata: {...baseMeta, timestamp: "2027-01-02T01:00:00.000Z"},
		components: [
			{
				type: "library",
				name: "alpha",
				version: "1.0.0",
				purl: compAlpha.purl,
				"bom-ref": compAlpha["bom-ref"],
			},
			{
				type: "library",
				name: "beta",
				version: "2.3.4",
				group: "@scope",
				purl: compBeta.purl,
				"bom-ref": compBeta["bom-ref"],
			},
			compOptional,
		],
		dependencies: [
			{
				ref: "pkg:npm/%40mapsight/root@0.0.0",
				dependsOn: [compBeta["bom-ref"], compAlpha["bom-ref"]],
			},
			{
				ref: compAlpha["bom-ref"],
				dependsOn: [compOptional["bom-ref"]],
			},
			{ref: compBeta["bom-ref"], dependsOn: []},
			{ref: compOptional["bom-ref"]},
		],
	};

	const storeA: CycloneDxDocument = {
		...lock,
		serialNumber: "urn:uuid:22222222-2222-4222-8222-222222222222",
		metadata: {...baseMeta, timestamp: "2027-01-02T02:00:00.000Z"},
		components: [compAlpha, compBeta, compOptional],
		// Simulate non-deterministic edge assignment from concurrent store walk.
		dependencies: [
			{
				ref: "pkg:npm/%40mapsight/root@0.0.0",
				dependsOn: [compAlpha["bom-ref"]],
			},
		],
	};

	const storeB: CycloneDxDocument = {
		...lock,
		serialNumber: "urn:uuid:33333333-3333-4333-8333-333333333333",
		metadata: {...baseMeta, timestamp: "2027-01-02T03:00:00.000Z"},
		components: [compOptional, compBeta, compAlpha],
		dependencies: [
			{
				ref: "pkg:npm/%40mapsight/root@0.0.0",
				dependsOn: [compBeta["bom-ref"]],
			},
		],
	};

	return {storeA, storeB, lock};
}

function makeSyntheticSpdxPair(): {
	storeA: SpdxDocument;
	storeB: SpdxDocument;
	lock: SpdxDocument;
} {
	const rootPkg = {
		SPDXID: "SPDXRef-RootPackage",
		name: "@mapsight/root",
		versionInfo: "0.0.0",
		downloadLocation: "NOASSERTION",
		filesAnalyzed: false,
		primaryPackagePurpose: "LIBRARY",
		externalRefs: [
			{
				referenceCategory: "PACKAGE-MANAGER",
				referenceType: "purl",
				referenceLocator: "pkg:npm/%40mapsight/root@0.0.0",
			},
		],
		licenseConcluded: "MIT",
		licenseDeclared: "MIT",
		copyrightText: "NOASSERTION",
	};

	const lock: SpdxDocument = {
		spdxVersion: "SPDX-2.3",
		dataLicense: "CC0-1.0",
		SPDXID: "SPDXRef-DOCUMENT",
		name: "@mapsight/root",
		documentNamespace:
			"https://spdx.org/spdxdocs/-mapsight-root-0.0.0-11111111-1111-4111-8111-111111111111",
		creationInfo: {
			created: "2027-01-02T01:00:00.000Z",
			creators: ["Tool: pnpm"],
		},
		packages: [
			rootPkg,
			{
				SPDXID: "SPDXRef-Package-alpha-1.0.0-0",
				name: "alpha",
				versionInfo: "1.0.0",
				downloadLocation:
					"https://registry.npmjs.org/alpha/-/alpha-1.0.0.tgz",
				filesAnalyzed: false,
				externalRefs: [
					{
						referenceCategory: "PACKAGE-MANAGER",
						referenceType: "purl",
						referenceLocator: "pkg:npm/alpha@1.0.0",
					},
				],
				licenseConcluded: "NOASSERTION",
				licenseDeclared: "NOASSERTION",
				copyrightText: "NOASSERTION",
			},
			{
				SPDXID: "SPDXRef-Package--scope-beta-2.3.4-1",
				name: "@scope/beta",
				versionInfo: "2.3.4",
				downloadLocation:
					"https://registry.npmjs.org/@scope/beta/-/beta-2.3.4.tgz",
				filesAnalyzed: false,
				externalRefs: [
					{
						referenceCategory: "PACKAGE-MANAGER",
						referenceType: "purl",
						referenceLocator: "pkg:npm/%40scope/beta@2.3.4",
					},
				],
				licenseConcluded: "NOASSERTION",
				licenseDeclared: "NOASSERTION",
				copyrightText: "NOASSERTION",
			},
		],
		relationships: [
			{
				spdxElementId: "SPDXRef-DOCUMENT",
				relatedSpdxElement: "SPDXRef-RootPackage",
				relationshipType: "DESCRIBES",
			},
			{
				spdxElementId: "SPDXRef-RootPackage",
				relatedSpdxElement: "SPDXRef-Package--scope-beta-2.3.4-1",
				relationshipType: "DEPENDS_ON",
			},
			{
				spdxElementId: "SPDXRef-RootPackage",
				relatedSpdxElement: "SPDXRef-Package-alpha-1.0.0-0",
				relationshipType: "DEPENDS_ON",
			},
		],
	};

	const storeA: SpdxDocument = {
		...lock,
		documentNamespace:
			"https://spdx.org/spdxdocs/-mapsight-root-0.0.0-22222222-2222-4222-8222-222222222222",
		creationInfo: {
			created: "2027-01-02T02:00:00.000Z",
			creators: ["Tool: pnpm"],
		},
		packages: [
			rootPkg,
			{
				...lock.packages[1]!,
				SPDXID: "SPDXRef-Package-alpha-1.0.0-9",
				licenseDeclared: "MIT",
				licenseConcluded: "MIT",
			},
			{
				...lock.packages[2]!,
				SPDXID: "SPDXRef-Package--scope-beta-2.3.4-10",
				licenseDeclared: "(MIT OR Apache-2.0)",
				licenseConcluded: "(MIT OR Apache-2.0)",
			},
		],
	};

	const storeB: SpdxDocument = {
		...storeA,
		documentNamespace:
			"https://spdx.org/spdxdocs/-mapsight-root-0.0.0-33333333-3333-4333-8333-333333333333",
		creationInfo: {
			created: "2027-01-02T03:00:00.000Z",
			creators: ["Tool: pnpm"],
		},
		packages: [storeA.packages[2]!, rootPkg, storeA.packages[1]!],
	};

	return {storeA, storeB, lock};
}

describe("SPDX expression parser and license policy evaluation", () => {
	it("parses simple, compound, parenthesized, and WITH expressions", () => {
		assert.deepEqual(parseSpdxExpression("MIT"), {
			kind: "id",
			value: "MIT",
		});
		assert.deepEqual(
			parseSpdxExpression("Apache-2.0 WITH LLVM-exception"),
			{
				kind: "id",
				value: "Apache-2.0",
			},
		);
		assert.ok(parseSpdxExpression("(BSD-2-Clause OR MIT OR Apache-2.0)"));
		assert.ok(parseSpdxExpression("(CC-BY-4.0 AND MIT)"));
		assert.equal(parseSpdxExpression("SEE LICENSE IN LICENSE.md"), null);
		assert.equal(parseSpdxExpression("(MIT OR"), null);
	});

	it("evaluates permissive and dual-licensed expressions cleanly", () => {
		const simple = evaluateLicenseExpression("MIT", "pkg-a", "prod");
		assert.equal(simple.classification, "allowed");
		assert.equal(simple.violation, false);

		// Dual-licensed (MIT OR WTFPL) elects the allowed permissive MIT branch.
		const dual = evaluateLicenseExpression(
			"(MIT OR WTFPL)",
			"expand-template",
			"dev",
		);
		assert.equal(dual.classification, "allowed");
		assert.equal(dual.effectiveLicense, "MIT");
		assert.equal(dual.violation, false);

		// Conjunctive CC-BY-4.0 AND MIT preserves attribution notice visibility.
		const attr = evaluateLicenseExpression(
			"(CC-BY-4.0 AND MIT)",
			"icons-pkg",
			"dev",
		);
		assert.equal(attr.classification, "allowed-attribution");
		assert.equal(attr.violation, false);
	});

	it("flags strong copyleft licenses as policy violations (negative controls)", () => {
		for (const expr of [
			"GPL-3.0-only",
			"GPL-2.0-or-later",
			"AGPL-3.0-or-later",
			"SSPL-1.0",
			"EUPL-1.2",
			"(MIT AND GPL-3.0-only)",
		]) {
			const res = evaluateLicenseExpression(expr, "bad-pkg", "prod");
			assert.equal(
				res.classification,
				"strong-copyleft",
				`expected strong-copyleft for ${expr}`,
			);
			assert.equal(res.violation, true, `expected violation for ${expr}`);
		}
	});

	it("distinguishes reviewed vs unreviewed weak-copyleft packages", () => {
		const reviewed = evaluateLicenseExpression(
			"MPL-2.0",
			"axe-core",
			"prod",
		);
		assert.equal(reviewed.classification, "weak-copyleft-reviewed");
		assert.equal(reviewed.violation, false);
		assert.ok(reviewed.rationale);

		const reviewedGlob = evaluateLicenseExpression(
			"LGPL-3.0-or-later",
			"@img/sharp-libvips-darwin-arm64",
			"prod",
		);
		assert.equal(reviewedGlob.classification, "weak-copyleft-reviewed");
		assert.equal(reviewedGlob.violation, false);

		// Unallowlisted weak-copyleft package must fail policy.
		const unreviewed = evaluateLicenseExpression(
			"LGPL-3.0-or-later",
			"unreviewed-geo-lib",
			"prod",
		);
		assert.equal(unreviewed.classification, "weak-copyleft-unreviewed");
		assert.equal(unreviewed.violation, true);
	});

	it("flags unknown, missing, unlicensed, and unlisted licenses as violations", () => {
		for (const raw of [
			"",
			undefined,
			"UNKNOWN",
			"UNLICENSED",
			"NOASSERTION",
			"SEE LICENSE IN LICENSE.txt",
		]) {
			const res = evaluateLicenseExpression(raw, "mystery-pkg", "prod");
			assert.equal(res.classification, "unknown-or-missing");
			assert.equal(res.violation, true);
		}

		const unlisted = evaluateLicenseExpression(
			"Custom-Commercial-2.0",
			"vendor-pkg",
			"prod",
		);
		assert.equal(unlisted.classification, "unlisted");
		assert.equal(unlisted.violation, true);
	});
});

describe("Deterministic SBOM normalization and schema validation", () => {
	it("produces byte-for-byte identical CycloneDX output regardless of input order or volatile headers", () => {
		const {storeA, storeB, lock} = makeSyntheticCdxPair();
		const normA = normalizeCycloneDx(storeA, lock, FIXED_TIMESTAMP);
		const normB = normalizeCycloneDx(storeB, lock, FIXED_TIMESTAMP);

		assert.equal(JSON.stringify(normA), JSON.stringify(normB));
		assert.equal(normA.metadata.timestamp, FIXED_TIMESTAMP);
		assert.match(normA.serialNumber, /^urn:uuid:/);
		assert.deepEqual(validateCycloneDx(normA), {valid: true, errors: []});
	});

	it("produces byte-for-byte identical SPDX output with canonical traversal-independent SPDXIDs", () => {
		const {storeA, storeB, lock} = makeSyntheticSpdxPair();
		const normA = normalizeSpdx(storeA, lock, FIXED_TIMESTAMP);
		const normB = normalizeSpdx(storeB, lock, FIXED_TIMESTAMP);

		assert.equal(JSON.stringify(normA), JSON.stringify(normB));
		assert.equal(normA.creationInfo.created, FIXED_TIMESTAMP);
		assert.equal(normA.packages[0]?.SPDXID, "SPDXRef-RootPackage");
		assert.equal(
			normA.packages.find((pkg) => pkg.name === "alpha")?.licenseDeclared,
			"MIT",
		);
		assert.equal(
			normA.packages.find((pkg) => pkg.name === "@scope/beta")
				?.licenseDeclared,
			"(MIT OR Apache-2.0)",
		);
		assert.deepEqual(validateSpdx(normA), {valid: true, errors: []});
	});

	it("rejects malformed CycloneDX and SPDX documents", () => {
		const {storeA, lock} = makeSyntheticCdxPair();
		const brokenCdx = normalizeCycloneDx(storeA, lock, FIXED_TIMESTAMP);
		brokenCdx.serialNumber = "not-a-uuid";
		brokenCdx.dependencies.push({
			ref: "pkg:npm/alpha@1.0.0",
			dependsOn: ["pkg:npm/does-not-exist@9.9.9"],
		});
		const cdxCheck = validateCycloneDx(brokenCdx);
		assert.equal(cdxCheck.valid, false);
		assert.ok(cdxCheck.errors.some((e) => e.includes("serialNumber")));
		assert.ok(cdxCheck.errors.some((e) => e.includes("does-not-exist")));

		const spdxPair = makeSyntheticSpdxPair();
		const brokenSpdx = normalizeSpdx(
			spdxPair.storeA,
			spdxPair.lock,
			FIXED_TIMESTAMP,
		);
		brokenSpdx.relationships = [
			{
				spdxElementId: "SPDXRef-RootPackage",
				relatedSpdxElement: "SPDXRef-Missing",
				relationshipType: "DEPENDS_ON",
			},
		];
		const spdxCheck = validateSpdx(brokenSpdx);
		assert.equal(spdxCheck.valid, false);
		assert.ok(spdxCheck.errors.some((e) => e.includes("SPDXRef-Missing")));
		assert.ok(spdxCheck.errors.some((e) => e.includes("DESCRIBES")));
	});

	it("resolves deterministic timestamps from override and SOURCE_DATE_EPOCH", () => {
		assert.equal(
			resolveDeterministicTimestamp(process.cwd(), FIXED_TIMESTAMP, {}),
			FIXED_TIMESTAMP,
		);
		assert.equal(
			resolveDeterministicTimestamp(process.cwd(), undefined, {
				SOURCE_DATE_EPOCH: "1767312000",
			}),
			"2026-01-02T00:00:00.000Z",
		);
		assert.equal(
			deterministicUuidV5("same-payload"),
			deterministicUuidV5("same-payload"),
		);
		assert.notEqual(
			deterministicUuidV5("payload-a"),
			deterministicUuidV5("payload-b"),
		);
	});
});

describe("License report generation, prod/dev separation, and CLI exit codes", () => {
	let tempDir: string;

	before(() => {
		tempDir = mkdtempSync(path.join(tmpdir(), "sbom-inventory-test-"));
	});

	after(() => {
		rmSync(tempDir, {recursive: true, force: true});
	});

	it("separates prod vs dev-only dependencies, strips local paths, and flags uninstalled optional entries", () => {
		const {storeA, lock} = makeSyntheticCdxPair();
		const normCdx = normalizeCycloneDx(storeA, lock, FIXED_TIMESTAMP);

		const prodLicenses: PnpmLicensesJson = {
			MIT: [
				{
					name: "alpha",
					versions: ["1.0.0"],
					paths: ["/secret/host/path/node_modules/alpha"],
					license: "MIT",
				},
			],
		};
		const devLicenses: PnpmLicensesJson = {
			MIT: [
				{
					name: "alpha",
					versions: ["1.0.0"],
					paths: ["/secret/host/path/node_modules/alpha"],
					license: "MIT",
				},
			],
			"(MIT OR Apache-2.0)": [
				{
					name: "@scope/beta",
					versions: ["2.3.4"],
					paths: ["/secret/host/path/node_modules/@scope/beta"],
					license: "(MIT OR Apache-2.0)",
				},
			],
		};
		const allLicenses: PnpmLicensesJson = {
			...devLicenses,
		};

		const report = buildLicenseReport({
			timestamp: FIXED_TIMESTAMP,
			pnpmVersion: "11.1.2",
			prodLicenses,
			devLicenses,
			allLicenses,
			fullCycloneDx: normCdx,
			prodCycloneDx: normCdx,
		});

		assert.equal(report.passed, true);
		assert.equal(report.counts.installedTotal, 2);
		assert.equal(report.counts.installedProd, 1);
		assert.equal(report.counts.installedDevOnly, 1);
		assert.equal(report.counts.uninstalledPlatformOptional, 1);
		assert.equal(
			report.flagged.uninstalledPlatformOptional[0]?.name,
			"native-win32-x64",
		);

		const jsonText = JSON.stringify(report);
		const mdText = renderLicenseReportMarkdown(report);
		assert.equal(jsonText.includes("/secret/host/path"), false);
		assert.equal(mdText.includes("/secret/host/path"), false);
		assert.ok(mdText.includes("**Policy status:** PASS"));
		assert.ok(mdText.includes("Production Dependencies (`--prod`)"));
		assert.ok(mdText.includes("Dev-Only Dependencies"));
	});

	it("returns clean exit code 0 on valid synthetic artifacts and exit code 1 on copyleft violations or tampered manifest", () => {
		const {storeA, lock} = makeSyntheticCdxPair();
		const spdxPair = makeSyntheticSpdxPair();
		const bomCdx = normalizeCycloneDx(storeA, lock, FIXED_TIMESTAMP);
		const bomSpdx = normalizeSpdx(
			spdxPair.storeA,
			spdxPair.lock,
			FIXED_TIMESTAMP,
		);

		const cleanReport = buildLicenseReport({
			timestamp: FIXED_TIMESTAMP,
			pnpmVersion: "11.1.2",
			prodLicenses: {
				MIT: [{name: "alpha", versions: ["1.0.0"], license: "MIT"}],
			},
			devLicenses: {
				"(MIT OR Apache-2.0)": [
					{
						name: "@scope/beta",
						versions: ["2.3.4"],
						license: "(MIT OR Apache-2.0)",
					},
				],
			},
			allLicenses: {
				MIT: [{name: "alpha", versions: ["1.0.0"], license: "MIT"}],
				"(MIT OR Apache-2.0)": [
					{
						name: "@scope/beta",
						versions: ["2.3.4"],
						license: "(MIT OR Apache-2.0)",
					},
				],
			},
			fullCycloneDx: bomCdx,
			prodCycloneDx: bomCdx,
		});

		const validDir = path.join(tempDir, "valid");
		mkdirSync(validDir, {recursive: true});

		const files: Record<string, string> = {
			"bom.cdx.json": `${JSON.stringify(bomCdx, null, 2)}\n`,
			"bom.spdx.json": `${JSON.stringify(bomSpdx, null, 2)}\n`,
			"bom.prod.cdx.json": `${JSON.stringify(bomCdx, null, 2)}\n`,
			"bom.prod.spdx.json": `${JSON.stringify(bomSpdx, null, 2)}\n`,
			"license-report.json": `${JSON.stringify(cleanReport, null, 2)}\n`,
			"license-report.md": renderLicenseReportMarkdown(cleanReport),
		};

		const manifestEntries = [];
		for (const [file, content] of Object.entries(files)) {
			writeFileSync(path.join(validDir, file), content, "utf8");
			manifestEntries.push({
				file,
				bytes: Buffer.byteLength(content, "utf8"),
				sha256: execFileSync(
					process.execPath,
					[
						"-e",
						`const crypto = require("node:crypto"); const fs = require("node:fs"); process.stdout.write(crypto.createHash("sha256").update(fs.readFileSync(process.argv[1], "utf8")).digest("hex"));`,
						path.join(validDir, file),
					],
					{encoding: "utf8"},
				),
			});
		}

		const manifest: ArtifactManifest = {
			schemaVersion: 1,
			timestamp: FIXED_TIMESTAMP,
			pnpmVersion: "11.1.2",
			cyclonedxSpecVersion: "1.7",
			spdxVersion: "SPDX-2.3",
			files: manifestEntries,
		};
		writeFileSync(
			path.join(validDir, "manifest.json"),
			`${JSON.stringify(manifest, null, 2)}\n`,
			"utf8",
		);

		assert.equal(verifyArtifactDirectory(validDir).ok, true);

		// CLI check --existing exits 0.
		const okOut = execFileSync(
			process.execPath,
			[SCRIPT_PATH, "check", "--existing", "--out", validDir],
			{encoding: "utf8"},
		);
		assert.ok(okOut.includes("SBOM check passed"));

		// Negative control: inject a GPL-3.0-only dependency and re-sign manifest -> must fail policy with exit code 1.
		const badReport = buildLicenseReport({
			timestamp: FIXED_TIMESTAMP,
			pnpmVersion: "11.1.2",
			prodLicenses: {
				"GPL-3.0-only": [
					{
						name: "copyleft-lib",
						versions: ["1.0.0"],
						license: "GPL-3.0-only",
					},
				],
			},
			devLicenses: {},
			allLicenses: {
				"GPL-3.0-only": [
					{
						name: "copyleft-lib",
						versions: ["1.0.0"],
						license: "GPL-3.0-only",
					},
				],
			},
			fullCycloneDx: bomCdx,
			prodCycloneDx: bomCdx,
			policy: DEFAULT_LICENSE_POLICY,
		});
		assert.equal(badReport.passed, false);
		assert.equal(badReport.counts.violations, 1);

		const badReportText = `${JSON.stringify(badReport, null, 2)}\n`;
		writeFileSync(
			path.join(validDir, "license-report.json"),
			badReportText,
			"utf8",
		);

		// Tampered manifest + policy violation must both be caught.
		const badVerify = verifyArtifactDirectory(validDir);
		assert.equal(badVerify.ok, false);
		assert.ok(badVerify.errors.some((e) => e.includes("SHA-256 mismatch")));
		assert.ok(
			badVerify.errors.some((e) =>
				e.includes(
					"copyleft-lib@1.0.0 (GPL-3.0-only) -> strong-copyleft",
				),
			),
		);

		let exitStatus = 0;
		try {
			execFileSync(
				process.execPath,
				[SCRIPT_PATH, "check", "--existing", "--out", validDir],
				{encoding: "utf8", stdio: "pipe"},
			);
		} catch (error) {
			const execError = error as {status?: number; stderr?: string};
			exitStatus = execError.status ?? 1;
			assert.ok(
				(execError.stderr ?? "").includes("strong-copyleft"),
				"stderr should report strong-copyleft violation",
			);
		}
		assert.equal(exitStatus, 1);

		// Verify report markdown mentions FAIL when violations exist.
		const badMd = renderLicenseReportMarkdown(badReport);
		assert.ok(badMd.includes("FAIL (1 violation)"));
		assert.ok(badMd.includes("copyleft-lib"));
		assert.ok(
			readFileSync(path.join(validDir, "manifest.json"), "utf8").includes(
				"11.1.2",
			),
		);
	});
});
