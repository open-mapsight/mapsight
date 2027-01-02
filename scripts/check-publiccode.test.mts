import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {describe, it} from "node:test";
import {fileURLToPath} from "node:url";

import {
	checkPubliccodeFile,
	parsePubliccodeYaml,
	validatePubliccode,
} from "./check-publiccode.mts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function validDoc(): Record<string, unknown> {
	return {
		publiccodeYmlVersion: "0.4",
		name: "Example Map Library",
		url: "https://github.com/example/maps",
		landingURL: "https://example.org",
		softwareVersion: "1.0.0",
		releaseDate: "2026-12-24",
		platforms: ["web"],
		categories: ["geographic-information-systems", "data-visualization"],
		developmentStatus: "beta",
		softwareType: "library",
		localisation: {
			localisationReady: true,
			availableLanguages: ["de", "en"],
		},
		intendedAudience: {
			countries: ["DE"],
			scope: ["local-authorities", "transportation"],
		},
		description: {
			de: {
				genericName: "Kartenbibliothek",
				shortDescription: "Interaktive Themenkarten für Websites.",
				longDescription: "A".repeat(200),
				features: ["Karte und Liste"],
			},
			en: {
				genericName: "Map library",
				shortDescription: "Interactive thematic maps for websites.",
				longDescription: "B".repeat(200),
				features: ["Map and list"],
			},
		},
		legal: {
			license: "MIT",
			mainCopyrightOwner: "Example contributors",
		},
		maintenance: {
			type: "community",
			contacts: [
				{
					name: "Example Maintainers",
					email: "contact@example.org",
				},
			],
		},
	};
}

describe("repository publiccode.yml", () => {
	it("passes publiccode.yml v0.4 schema validation", () => {
		const errors = checkPubliccodeFile();
		assert.deepEqual(errors, []);
	});

	it("declares v0.4, MIT license, and both DE and EN descriptions", () => {
		const raw = readFileSync(path.join(ROOT, "publiccode.yml"), "utf8");
		const parsed = parsePubliccodeYaml(raw);

		assert.equal(parsed.publiccodeYmlVersion, "0.4");
		assert.equal(parsed.name, "Mapsight");
		assert.equal(parsed.softwareType, "library");

		const legal = parsed.legal as Record<string, unknown>;
		assert.equal(legal.license, "MIT");

		const description = parsed.description as Record<
			string,
			Record<string, unknown>
		>;
		assert.ok(description.de, "de description required");
		assert.ok(description.en, "en description required");
		assert.ok(
			typeof description.de.shortDescription === "string" &&
				description.de.shortDescription.length <= 150,
		);
		assert.ok(
			typeof description.en.shortDescription === "string" &&
				description.en.shortDescription.length <= 150,
		);
		assert.ok(
			typeof description.de.longDescription === "string" &&
				description.de.longDescription.length >= 150,
		);
		assert.ok(
			typeof description.en.longDescription === "string" &&
				description.en.longDescription.length >= 150,
		);
	});
});

describe("parsePubliccodeYaml", () => {
	it("parses nested maps, sequences of objects, quotes, and block scalars", () => {
		const parsed = parsePubliccodeYaml(`
# leading comment
publiccodeYmlVersion: "0.4"
name: Mapsight
localisation:
  localisationReady: true
  availableLanguages:
    - de
    - en
description:
  en:
    shortDescription: >-
      First line
      second line
    longDescription: |
      Paragraph one.

      Paragraph two with: colon.
maintenance:
  type: community
  contacts:
    - name: Example Maintainer
      email: "contact@example.org" # inline comment
`);

		assert.equal(parsed.publiccodeYmlVersion, "0.4");
		assert.equal(
			(parsed.localisation as Record<string, unknown>).localisationReady,
			true,
		);
		const en = (
			parsed.description as Record<string, Record<string, unknown>>
		).en;
		assert.equal(en?.shortDescription, "First line second line");
		assert.equal(
			en?.longDescription,
			"Paragraph one.\n\nParagraph two with: colon.\n",
		);
		const contacts = (
			parsed.maintenance as Record<string, Array<Record<string, unknown>>>
		).contacts;
		assert.deepEqual(contacts, [
			{name: "Example Maintainer", email: "contact@example.org"},
		]);
	});
});

describe("validatePubliccode", () => {
	it("accepts a valid document", () => {
		assert.deepEqual(validatePubliccode(validDoc()), []);
	});

	it("rejects non-schema categories, lowercase countries, and placeholders", () => {
		const doc = validDoc();
		doc.url = "https://gitlab.opencode.de/<group>/mapsight";
		doc.categories = ["geographic-information-systems", "smart-city"];
		doc.intendedAudience = {
			countries: ["de"],
			scope: ["local-authorities"],
		};

		const errors = validatePubliccode(doc);
		assert.ok(errors.some((e) => e.includes("url:")));
		assert.ok(errors.some((e) => e.includes('"smart-city"')));
		assert.ok(errors.some((e) => e.includes("intendedAudience.countries")));
	});

	it("enforces description lengths and single-line shortDescription", () => {
		const doc = validDoc();
		const desc = doc.description as Record<string, Record<string, unknown>>;
		desc.en!.shortDescription = `${"x".repeat(151)}`;
		desc.de!.shortDescription = "line 1\nline 2";
		desc.en!.longDescription = "too short";
		desc.en!.genericName = "g".repeat(36);

		const errors = validatePubliccode(doc);
		assert.ok(
			errors.some((e) => e.includes("en.shortDescription: exceeds 150")),
		);
		assert.ok(
			errors.some((e) =>
				e.includes("de.shortDescription: must be a single line"),
			),
		);
		assert.ok(
			errors.some((e) =>
				e.includes("en.longDescription: must be 150..10000"),
			),
		);
		assert.ok(
			errors.some((e) => e.includes("en.genericName: must be 1..35")),
		);
	});

	it("enforces maintenance contact/contractor rules and invalid dates", () => {
		const doc = validDoc();
		doc.releaseDate = "2026-02-30";
		doc.maintenance = {
			type: "community",
			contractors: [{name: "Acme", until: "2027-12-31"}],
		};

		const errors = validatePubliccode(doc);
		assert.ok(errors.some((e) => e.includes("releaseDate:")));
		assert.ok(errors.some((e) => e.includes("maintenance.contacts:")));
		assert.ok(errors.some((e) => e.includes("maintenance.contractors:")));
	});

	it("rejects unknown top-level keys and unquoted numeric version", () => {
		const doc = validDoc();
		doc.publiccodeYmlVersion = 0.4;
		doc.unexpectedKey = true;

		const errors = validatePubliccode(doc);
		assert.ok(errors.some((e) => e.includes("publiccodeYmlVersion:")));
		assert.ok(errors.some((e) => e.includes("unexpectedKey:")));
	});
});
