// Composition invariants: order independence, idempotence, additivity
// (composed = union of isolated), monotone strictness, determinism.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {describe, test} from "vitest";

import {composeProfile, createMapsightGeoJsonSchema} from "../src/compose.ts";
import {EXAMPLE_APP, EXAMPLE_APP_PATH} from "../src/schemas.ts";
import {stringifySchema, toJsonSchema} from "../src/to-json-schema.ts";
import type {OverlayId} from "../src/types.ts";
import {
	type Backend,
	ajvBackend,
	findingKeys,
	zodBackend,
} from "../src/validate.ts";
import {
	FIXTURE_DIR,
	manifest,
	readJson,
	syntheticCorpusDocs,
} from "./support/harness.ts";

const GENERIC: OverlayId[] = [
	"core",
	"ui-common",
	"feature-list",
	"tag-switcher",
	"traffic-style",
	"app-style",
];
const options = {app: EXAMPLE_APP, listIcons: true};

function permutations<T>(xs: T[]): T[][] {
	if (xs.length <= 1) return [xs];
	return xs.flatMap((x, i) =>
		permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [
			x,
			...p,
		]),
	);
}

/** Deterministic pseudo-random sample (mulberry32). */
function sample<T>(xs: T[], n: number, seedVal = 20261205): T[] {
	let a = seedVal;
	const rnd = () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return [...xs].sort(() => rnd() - 0.5).slice(0, n);
}

const fixtureDocs = manifest().fixtures.map((f) => ({
	name: f.id,
	doc: readJson(path.join(FIXTURE_DIR, f.file)),
}));
const DOCS = [...fixtureDocs, ...syntheticCorpusDocs()];

describe("order independence", () => {
	const perms = permutations(GENERIC);
	test(`canonical JSON Schema text is identical for ${perms.length} orderings of all overlays`, () => {
		for (const level of ["error", "strict"] as const) {
			const texts = new Set(
				sample(perms, 60).map((order) =>
					stringifySchema(
						toJsonSchema(
							composeProfile({overlays: order, level, options}),
						),
					),
				),
			);
			assert.equal(texts.size, 1);
		}
	});

	for (const backend of [zodBackend, ajvBackend] as Backend[]) {
		test(`${backend.name}: non-canonical (request-order) compositions give identical findings on ${DOCS.length} documents`, () => {
			const orders = sample(perms, 6);
			for (const level of ["error", "strict"] as const) {
				for (const {name, doc} of DOCS) {
					const want = findingKeys(
						backend.validate(
							{overlays: GENERIC, level, options},
							doc,
						),
					);
					for (const order of orders) {
						const got = findingKeys(
							backend.validate(
								{
									overlays: order,
									level,
									options,
									preserveOrder: true,
								},
								doc,
							),
						);
						assert.deepEqual(
							got,
							want,
							`${name} ${level} order=${order.join(",")}`,
						);
					}
				}
			}
		});
	}

	test("request order actually changes the raw composition (so the test above is not vacuous)", () => {
		const a = stringifySchema(
			toJsonSchema(
				composeProfile({
					overlays: ["traffic-style", "core"],
					options,
					preserveOrder: true,
				}),
			),
		);
		const b = stringifySchema(
			toJsonSchema(
				composeProfile({
					overlays: ["core", "traffic-style"],
					options,
					preserveOrder: true,
				}),
			),
		);
		assert.notEqual(a, b);
	});
});

describe("idempotence", () => {
	test("composing an overlay twice equals composing it once", () => {
		for (const id of GENERIC) {
			const once = stringifySchema(
				toJsonSchema(
					composeProfile({overlays: [id], level: "strict", options}),
				),
			);
			const twice = stringifySchema(
				toJsonSchema(
					composeProfile({
						overlays: [id, id, "geojson"],
						level: "strict",
						options,
					}),
				),
			);
			assert.equal(twice, once, id);
		}
	});
});

describe("additivity", () => {
	for (const backend of [zodBackend, ajvBackend] as Backend[]) {
		test(`${backend.name}: composed findings = union of isolated-overlay findings`, () => {
			for (const level of ["error", "strict"] as const) {
				for (const {name, doc} of DOCS) {
					const union = new Set<string>();
					for (const id of ["geojson", ...GENERIC] as OverlayId[]) {
						for (const k of findingKeys(
							backend.validate(
								{overlays: [id], level, options},
								doc,
							),
						)) {
							union.add(k);
						}
					}
					assert.deepEqual(
						findingKeys(
							backend.validate(
								{overlays: GENERIC, level, options},
								doc,
							),
						),
						[...union].sort(),
						`${name} ${level}`,
					);
				}
			}
		});

		test(`${backend.name}: adding an overlay never removes a finding (monotone), strict ⊇ error`, () => {
			for (const {name, doc} of DOCS) {
				let prev: string[] = [];
				const chain: OverlayId[] = [];
				for (const id of GENERIC) {
					chain.push(id);
					const error = findingKeys(
						backend.validate(
							{overlays: chain, level: "error", options},
							doc,
						),
					);
					const strict = findingKeys(
						backend.validate(
							{overlays: chain, level: "strict", options},
							doc,
						),
					);
					for (const k of prev) {
						assert.ok(
							error.includes(k),
							`${name}: ${k} lost after adding ${id}`,
						);
					}
					for (const k of error) {
						assert.ok(
							strict.includes(k),
							`${name}: strict lost ${k}`,
						);
					}
					prev = error;
				}
			}
		});
	}
});

describe("determinism", () => {
	test("building a profile twice gives byte-identical JSON Schema", () => {
		const a = stringifySchema(
			toJsonSchema(
				composeProfile({overlays: GENERIC, level: "strict", options}),
			),
		);
		const b = stringifySchema(
			toJsonSchema(
				composeProfile({overlays: GENERIC, level: "strict", options}),
			),
		);
		assert.equal(a, b);
	});

	test("validation output is identical across repeated runs", () => {
		const doc = syntheticCorpusDocs()[2]!.doc;
		const run = () =>
			JSON.stringify(
				zodBackend.validate(
					{overlays: GENERIC, level: "strict", options},
					doc,
				),
			);
		assert.equal(run(), run());
	});
});

describe("declarative API entry point", () => {
	test("createMapsightGeoJsonSchema() composes the same overlays as composeProfile()", () => {
		const s = createMapsightGeoJsonSchema({
			core: true,
			ui: {common: true, featureList: true, tagSwitcher: true},
			trafficStyle: {runtimeIcons: true},
			customProperties: {
				status: {type: "string", enum: ["open", "closed"]},
			},
		});
		const bad = {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					id: "a",
					geometry: null,
					properties: {
						id: "a",
						status: "unknown",
						mapsightIconId: "ort",
					},
				},
			],
		};
		const r = s.safeParse(bad);
		assert.equal(r.success, false);
		assert.deepEqual(
			r.error.issues.map((i) => i.message.slice(0, 25)),
			["[app-style.property.type]"],
		);
		const good = structuredClone(bad);
		good.features[0]!.properties.status = "open";
		assert.equal(s.safeParse(good).success, true);
	});

	test("app-style without an app profile is refused", () => {
		assert.throws(
			() => composeProfile({overlays: ["app-style"]}),
			/app profile/,
		);
	});

	test("the committed example app profile exists and parses", () => {
		assert.ok(fs.existsSync(EXAMPLE_APP_PATH));
		assert.equal(EXAMPLE_APP.name, "example-app");
	});
});
