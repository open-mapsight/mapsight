---
"@mapsight/flat-style-migrator": minor
---

Add opt-in `@mapsight/flat-style-migrator` package with:

- Single canonical mapping table between Mapsight constructor-style vector style properties and OpenLayers flat-style names.
- PostCSS-SCSS AST codemod and `mapsight-flat-style-migrate` CLI (`--check`, `--report`, `--write --allow-write-root`) that rewrites safe one-to-one property names while preserving comments, formatting, nesting, and mixins, and flags lossy pairs, inert lower-case aliases, dead OpenLayers 10 keys, and interpolated property names for review.
- Opt-in Stage-1 compile pre-pass (`canonicalizeFlatStyleCss`) and runtime declaration wrapper (`normalizeDeclaration`, `withFlatStyleNormalization`), plus a Stage-2 `toFlatStyle` converter with lossy diagnostics.
- OpenLayers flat-style vocabulary drift checker and `mapsight-flat-style-drift` CLI comparing the property table against installed OpenLayers definitions and Mapsight runtime behavior.
