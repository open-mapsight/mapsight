// Write the seeded-invalid conformance suite: tests/fixtures/{valid,invalid}/ + manifest.json.
import fs from "node:fs";
import path from "node:path";

import {ruleById} from "../src/overlays/index.ts";
import {EXAMPLE_APP, ROOT} from "../src/schemas.ts";
import {
	FIXTURES,
	buildFixture,
	overlayOf,
	seed,
} from "../tests/fixtures/spec.ts";

const dir = path.join(ROOT, "tests/fixtures");
const json = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`;
fs.rmSync(path.join(dir, "invalid"), {recursive: true, force: true});
fs.mkdirSync(path.join(dir, "invalid"), {recursive: true});
fs.mkdirSync(path.join(dir, "valid"), {recursive: true});
fs.writeFileSync(path.join(dir, "valid/seed.geojson"), json(seed()));

const manifest = FIXTURES.map((f) => {
	const rule = ruleById(f.rule);
	if (!rule) throw new Error(`fixture ${f.id}: unknown rule ${f.rule}`);
	const file = `invalid/${f.id.replace("#", "--")}.geojson`;
	fs.writeFileSync(path.join(dir, file), json(buildFixture(f)));
	return {
		id: f.id,
		rule: f.rule,
		overlay: overlayOf(f.rule),
		severity: rule.severity,
		what: f.what,
		file,
		at: f.at === undefined ? 0 : f.at,
		options: {
			listIcons: Boolean(f.listIcons),
			app: f.app ? EXAMPLE_APP.name : null,
		},
		strictAlso: f.strictAlso ?? [],
		composedAlso: f.composedAlso ?? [],
	};
});
fs.writeFileSync(
	path.join(dir, "manifest.json"),
	`${JSON.stringify({seed: "valid/seed.geojson", fixtures: manifest}, null, "\t")}\n`,
);
console.log(
	`tests/fixtures: seed + ${manifest.length} invalid fixtures covering ${new Set(manifest.map((m) => m.rule)).size} rules`,
);
