# `@mapsight/geojson-profile`

Composable Zod capability overlays, generated JSON Schema (draft 2020-12) artifacts, and CLI validation for the Mapsight GeoJSON profile.

## Capability overlays

Validation is structured as seven composable layers. Every composition automatically includes the `geojson` base layer and merges overlays in canonical order so results are commutative, idempotent, and monotone:

| Layer | Overlay         | Scope                                                                                                                                                                    |
| ----- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | `geojson`       | RFC 7946 `FeatureCollection`, `Feature`, seven geometry types, positions, WGS84 lon/lat bounds, closed linear rings, `bbox`                                              |
| 2     | `core`          | Required string `feature.id` and `properties.id`, strict equality (`===`), collection-wide uniqueness, drawable geometry and RFC 7946 hygiene checks                     |
| 3     | `ui-common`     | `name`, `title`, `description`, `tooltip`, safe `permanentLink` URLs, raw-HTML warnings                                                                                  |
| 4     | `feature-list`  | `group`, `listName`, `listInformation`, `detailsUrl` (+ HTTPS check), `isIncompleteSuggest`, deprecated `overrideListHtml`, row labels, optional `listIcons` requirement |
| 5     | `tag-switcher`  | `tagGroups` map shape (`{ tags: string[], andJunction?: boolean }`) and coverage checks                                                                                  |
| 6     | `traffic-style` | `mapsightIconId` grammar (`iconId[/bg[/fg[/border]]]`), registered `@mapsight/traffic-style` icon IDs, reserved `state` selector                                         |
| 7     | `app-style`     | Declarative per-app properties (`type`, `enum`, `pattern`, `required`) referenced by compiled vector styles (`attr(...)`)                                                |

Each overlay supports two levels:

- **`error` (contract):** rules whose violation breaks Mapsight or RFC 7946 interoperability (`FAIL`).
- **`strict` (contract + warnings):** data-provider strict mode adding advisory rules such as raw-HTML checks, HTTPS `detailsUrl`, right-hand-rule ring winding, unknown icon IDs, and foreign member hygiene (`WARN` at default level, invalid at `strict` level).

## Programmatic API

The default entry point (`@mapsight/geojson-profile`) uses Zod only (with `z.config({jitless: true})` for CSP-safe execution without `eval`). Import Ajv JSON Schema cross-validation from `@mapsight/geojson-profile/validate`.

### Declarative schema helper

```ts
import {createMapsightGeoJsonSchema} from "@mapsight/geojson-profile";

const schema = createMapsightGeoJsonSchema({
	core: true,
	ui: {common: true, featureList: {listIcons: true}, tagSwitcher: true},
	trafficStyle: {runtimeIcons: true},
	customProperties: {
		status: {type: "string", enum: ["active", "seasonal", "closed"]},
		category: {
			type: "string",
			required: true,
			pattern: "^[0-9]{3}_[a-z]+$",
		},
	},
	strict: false,
});

const result = schema.safeParse(geojsonDocument);
```

### Composing profiles, generating JSON Schema, and classifying documents

```ts
import {
	classify,
	composeProfile,
	normalizeIds,
	toJsonSchema,
	zodBackend,
} from "@mapsight/geojson-profile";
import {ajvBackend} from "@mapsight/geojson-profile/validate";

const profile = composeProfile({
	overlays: ["core", "ui-common", "feature-list"],
	level: "strict",
});

// Export as JSON Schema (draft 2020-12)
const jsonSchema = toJsonSchema(profile);

// Classify a GeoJSON document across applicable overlays
const zodResult = classify(doc, zodBackend);
const ajvResult = classify(doc, ajvBackend);

// Copy missing feature.id <-> properties.id before validation
const {doc: normalized, changed} = normalizeIds(doc, "copy-missing");
```

## Generated JSON Schema (draft 2020-12)

Pre-generated schemas are shipped under [`schemas/`](schemas/index.json) and can also be imported via `@mapsight/geojson-profile/schemas/*`:

- `schemas/overlays/*.schema.json` — isolated per-overlay schemas (`error` and `.strict`)
- `schemas/profiles/*.schema.json` — named composed profiles (`mapsight-core`, `mapsight-ui-feature-list`, `mapsight-ui-tags`, `mapsight-traffic-style`, `mapsight-full`, each in `error` and `.strict`)
- `schemas/detect/*.detect.schema.json` — applicability probes used in auto-detection mode
- `schemas/index.json` — manifest with SHA-256 checksums

### Rule annotations and semantic vocabulary

Every validating subschema carries `x-rule` (or `x-rule-<keyword>`) annotations naming the exact registry rule ID so diagnostics from Zod, Ajv, and Python validators map to the same `rule@feature` keys.

Four rules cannot be expressed in standard JSON Schema 2020-12 and are emitted as boolean vocabulary keywords:

| Keyword                       | Rule ID                  | Meaning                                                             |
| ----------------------------- | ------------------------ | ------------------------------------------------------------------- |
| `x-mapsight-closedRing`       | `geojson.ring.closed`    | First and last positions of a linear ring are identical             |
| `x-mapsight-ringWinding`      | `geojson.ring.winding`   | Exterior rings counter-clockwise, holes clockwise (RFC 7946 §3.1.6) |
| `x-mapsight-idMatch`          | `core.id.match`          | `feature.id` and `properties.id` are identical in type and value    |
| `x-mapsight-uniqueFeatureIds` | `core.feature-id.unique` | `feature.id` values are unique after `String()` coercion            |

Independent implementations of this vocabulary are provided in [`src/semantic-json.ts`](src/semantic-json.ts) (Ajv 2020-12) and [`scripts/py/validate_schema.py`](scripts/py/validate_schema.py) (`python-jsonschema`).

## CLI (`mapsight-geojson-profile`)

```bash
# Validate one or more GeoJSON files or directories (auto-detecting overlays)
mapsight-geojson-profile validate ./data --backend both --format md

# Fail on warnings too, with an app/style profile
mapsight-geojson-profile validate ./venues.geojson \
  --overlays core,app-style \
  --app profiles/example-app.app.json \
  --fail-on warning

# Print a composed JSON Schema (draft 2020-12)
mapsight-geojson-profile schema --overlays core,traffic-style --level strict

# Verify committed schemas/ match the Zod definitions
mapsight-geojson-profile schemas --check

# List all capability rules (Markdown or JSON)
mapsight-geojson-profile rules --format json

# Normalize missing feature.id / properties.id before validation
mapsight-geojson-profile normalize ./input.geojson --strategy copy-missing --out ./output.geojson
```

Exit codes:

- `0` — valid (`PASS`, or `WARN` when `--fail-on error`)
- `1` — profile validation failed (or `schemas --check` detected drift)
- `2` — CLI usage or JSON input error
- `3` — Zod vs Ajv cross-validation disagreement (`--backend both`)

## Scripts

```bash
pnpm --filter @mapsight/geojson-profile build
pnpm --filter @mapsight/geojson-profile typecheck
pnpm --filter @mapsight/geojson-profile test
pnpm --filter @mapsight/geojson-profile lint
pnpm --filter @mapsight/geojson-profile gen:schemas
pnpm --filter @mapsight/geojson-profile check:schemas
```
