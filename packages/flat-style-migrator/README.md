# `@mapsight/flat-style-migrator`

Opt-in OpenLayers flat-style SCSS migrator, Stage-1 normalizer, and vocabulary drift checker for Mapsight vector styles.

Existing Mapsight vector styles use OpenLayers constructor-style camelCase names (`zIndex`, `text-offsetX`, `text-textAlign`, `stroke-lineDash`, `regularShape-points`). Canonical OpenLayers flat-style names (`z-index`, `text-offset-x`, `text-align`, `stroke-line-dash`, `shape-points`) are all lower case, match `ol/style/flat.js`, and avoid silent corruption when formatters lowercase camelCase CSS properties.

This package is **strictly opt-in** and leaves default compiler and runtime behavior unchanged until enabled.

## What is included

- **Single property mapping table** (`KINDS`, `LEGACY_KEYS`, `resolvePath`, `canonicalFlatKeys`, `prefixCollisions`) covering all one-to-one mappings between Mapsight constructor options and OpenLayers flat-style keys.
- **PostCSS-SCSS AST codemod** (`migrateScss`, `mapsight-flat-style-migrate`):
    - Rewrites only unambiguous one-to-one property names (including Sass nested property blocks like `text: { offsetX: 4; }` -> `text: { offset-x: 4; }`), keeping comments, variables, mixins, and formatting byte-for-byte intact.
    - Never guesses on lossy X/Y pairs (`icon-sizeX`/`Y`, `icon-anchorX`/`Y`, `icon-offsetX`/`Y`), inert lower-case aliases (`text-offsetx`), dead OpenLayers 10 keys (`icon-snapToPixel`, `icon-imgSizeX`/`Y`), or Sass `#{$var}` interpolations — all are flagged for review.
    - Supports `--check`, `--report`, and `--write --allow-write-root <dir>` with pre-validated write confinement.
- **Stage-1 opt-in normalization**:
    - **Compile-time CSS pre-pass** (`canonicalizeFlatStyleCss`): normalizes canonical flat-style property names in compiled CSS before passing it to `@mapsight/vector-style-compiler`. Handles prefix collisions (`stroke-line-dash` vs `stroke-line-dash-offset`, `icon-anchor` vs `icon-anchor-origin`) and `text-value` cleanly.
    - **Runtime declaration wrapper** (`normalizeDeclaration`, `normalizeGroupedDeclaration`, `withFlatStyleNormalization`): normalizes canonical flat segments in compiled declaration trees before `declarationToStyle`. Legacy trees are returned by reference unchanged.
- **Stage-2 flat-style converter** (`toFlatStyle`, `isLossy`): converts a resolved Mapsight declaration into an OpenLayers `FlatStyle` literal while reporting lossy conversions as structured diagnostics.
- **Drift checker** (`buildDriftReport`, `driftMarkdown`, `mapsight-flat-style-drift`): compares the property table against the installed OpenLayers `ol/style/flat.js`, `ol/style/flat.d.ts`, constructor typedefs, and Mapsight's compiler/runtime files.

## CLI usage

### Migrate or check SCSS files

```sh
# Fail with exit code 1 if safe legacy renames remain
mapsight-flat-style-migrate --check src/vector-styles

# Also fail on declarations requiring manual review
mapsight-flat-style-migrate --check --fail-on-review src/vector-styles

# Write JSON and Markdown migration plan
mapsight-flat-style-migrate --report --out reports --corpus styles=src/vector-styles

# Apply safe renames in place (confined to --allow-write-root)
mapsight-flat-style-migrate --write --allow-write-root src/vector-styles src/vector-styles
```

### Check OpenLayers flat-style vocabulary drift

```sh
mapsight-flat-style-drift --out reports
```

## Programmatic usage

### Compile-time Stage-1 pre-pass

```ts
import {canonicalizeFlatStyleCss} from "@mapsight/flat-style-migrator/codemod";
import compileMapsightVectorStyle from "@mapsight/vector-style-compiler";

const css = "#poi { z-index: 2; text-value: attr(name); text-offset-x: 4; }";
const program = compileMapsightVectorStyle(canonicalizeFlatStyleCss(css));
```

### Runtime Stage-1 wrapper

```ts
import {withFlatStyleNormalization} from "@mapsight/flat-style-migrator/normalizer";

const normalizedOptions = withFlatStyleNormalization(styleOptions);
```

### SCSS migration

```ts
import {migrateScss} from "@mapsight/flat-style-migrator/codemod";

const result = migrateScss("#poi {\n\tzIndex: 2;\n\ttext-offsetX: 4;\n}\n");
console.log(result.status, result.changes.length, result.output);
```
