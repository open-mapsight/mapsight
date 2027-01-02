import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {composeProfile} from "../../src/compose.ts";
import {EXAMPLE_APP, ROOT} from "../../src/schemas.ts";
import {stringifySchema, toJsonSchema} from "../../src/to-json-schema.ts";
import type {Level, OverlayId, ProfileOptions} from "../../src/types.ts";
import {ajvBackend, findingKeys, zodBackend} from "../../src/validate.ts";
import {seed} from "../fixtures/spec.ts";

export const FIXTURE_DIR = path.join(ROOT, "tests/fixtures");
export const ALL_OVERLAYS: OverlayId[] = [
	"geojson",
	"core",
	"ui-common",
	"feature-list",
	"tag-switcher",
	"traffic-style",
	"app-style",
];

export interface ManifestEntry {
	id: string;
	rule: string;
	overlay: OverlayId;
	severity: "error" | "warning";
	what: string;
	file: string;
	at: number | null;
	options: {listIcons: boolean; app: string | null};
	strictAlso: string[];
	composedAlso: string[];
}

export function manifest(): {seed: string; fixtures: ManifestEntry[]} {
	return JSON.parse(
		fs.readFileSync(path.join(FIXTURE_DIR, "manifest.json"), "utf8"),
	) as {seed: string; fixtures: ManifestEntry[]};
}

export function readJson(file: string): unknown {
	return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
}

export function optionsOf(e: Pick<ManifestEntry, "options">): ProfileOptions {
	return {
		listIcons: e.options.listIcons,
		app: e.options.app ? EXAMPLE_APP : undefined,
	};
}

export type Run = {
	overlays: OverlayId[];
	level: Level;
	options: ProfileOptions;
};

export function keysBoth(
	run: Run,
	doc: unknown,
): {zod: string[]; ajv: string[]} {
	return {
		zod: findingKeys(zodBackend.validate(run, doc)),
		ajv: findingKeys(ajvBackend.validate(run, doc)),
	};
}

export const rulesOf = (keys: string[]) =>
	[...new Set(keys.map((k) => k.split("@")[0] ?? ""))].sort();

/** Scratch dir under the system temp directory. */
export function scratch(name: string): string {
	const base = path.join(
		os.tmpdir(),
		"mapsight-geojson-profile-tests",
		`${name}-${process.pid}`,
	);
	fs.rmSync(base, {recursive: true, force: true});
	fs.mkdirSync(base, {recursive: true});
	return base;
}

/** Synthetic multi-document dataset covering PASS, WARN, FAIL and ID edge cases. */
export function syntheticCorpusDocs(): Array<{name: string; doc: unknown}> {
	const clean = seed();

	const withWarn = seed();
	(withWarn.features[0]!.properties as Record<string, unknown>).description =
		"<b>Bold description</b>";
	(
		withWarn.features[0]!.properties as Record<string, unknown>
	).mapsightIconId = "poi";

	const missingPropertiesId = seed();
	for (const f of missingPropertiesId.features) {
		delete (f.properties as Record<string, unknown>).id;
	}

	const mismatchedIds = seed();
	mismatchedIds.features[0]!.id = "1001a1b2c3d4e5f60718293a4b5c6d7e8f90";
	(mismatchedIds.features[0]!.properties as Record<string, unknown>).id =
		1001;
	mismatchedIds.features[1]!.id = "1002";
	(mismatchedIds.features[1]!.properties as Record<string, unknown>).id =
		"1002-other";

	const duplicateIds = seed();
	duplicateIds.features[1]!.id = duplicateIds.features[0]!.id;
	(duplicateIds.features[1]!.properties as Record<string, unknown>).id =
		duplicateIds.features[0]!.id;

	const missingAllIds = {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				geometry: {
					type: "LineString",
					coordinates: [
						[10.0, 50.0],
						[10.1, 50.1],
					],
				},
				properties: {name: "Unnamed Route"},
			},
		],
	};

	const coreOnlyPass = {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				id: "line-only-1",
				geometry: {
					type: "LineString",
					coordinates: [
						[10.0, 50.0],
						[10.05, 50.05],
					],
				},
				properties: {id: "line-only-1"},
			},
		],
	};

	return [
		{name: "clean-full.geojson", doc: clean},
		{name: "core-only.geojson", doc: coreOnlyPass},
		{name: "warnings-only.geojson", doc: withWarn},
		{name: "missing-prop-id.geojson", doc: missingPropertiesId},
		{name: "mismatched-ids.geojson", doc: mismatchedIds},
		{name: "duplicate-ids.geojson", doc: duplicateIds},
		{name: "no-ids.geojson", doc: missingAllIds},
	];
}

export function writeSyntheticCorpus(name: string): string {
	const dir = scratch(name);
	for (const {name: fileName, doc} of syntheticCorpusDocs()) {
		fs.writeFileSync(
			path.join(dir, fileName),
			`${JSON.stringify(doc, null, 2)}\n`,
		);
	}
	return dir;
}

export function pythonAvailable(): boolean {
	try {
		execFileSync(
			"python3",
			["-I", "-c", "import jsonschema, referencing"],
			{
				stdio: "ignore",
			},
		);
		return true;
	} catch {
		return false;
	}
}

/** Validate (run, doc) pairs with the Python reference validator in one process. */
export function pythonKeys(
	items: Array<{id: string; run: Run; doc: string}>,
): Map<string, string[]> {
	const dir = scratch("python-pairs");
	const schemaFiles = new Map<string, string>();
	const pairs = items.map((it) => {
		const p = composeProfile(it.run);
		let file = schemaFiles.get(p.key);
		if (!file) {
			file = path.join(dir, `${schemaFiles.size}.schema.json`);
			fs.writeFileSync(file, stringifySchema(toJsonSchema(p)));
			schemaFiles.set(p.key, file);
		}
		return {id: it.id, schema: file, doc: it.doc};
	});
	const spec = path.join(dir, "pairs.json");
	fs.writeFileSync(spec, JSON.stringify(pairs));
	const out = execFileSync(
		"python3",
		[
			"-I",
			path.join(ROOT, "scripts/py/validate_schema.py"),
			"--pairs",
			spec,
		],
		{encoding: "utf8", maxBuffer: 64 * 1024 * 1024},
	);
	return new Map(
		(JSON.parse(out) as Array<{id: string; keys: string[]}>).map((r) => [
			r.id,
			r.keys,
		]),
	);
}
