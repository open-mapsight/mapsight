---
"@mapsight/vector-style-compiler": patch
"@mapsight/lib-ol": patch
"@mapsight/traffic-style": patch
"@mapsight/ui": minor
---

- `@mapsight/vector-style-compiler`: fix 20 inert lowercase, dead, or misspelled IDE metadata property names in `custom-css-properties.json` and generated IDE metadata; prevent properties ending in `-value` (such as `text-value`) from colliding with the internal `{value}` leaf marker during code generation; bind `state` from `props["state"]` and include `"state"` in `allowedProps` when stylesheets use pseudo-state selectors (`:selected`, `#style :selected`).
- `@mapsight/lib-ol`: treat nested `{value: ...}` declarations under style constructors as child properties instead of primitive leaf values in `declarationToStyle`.
- `@mapsight/traffic-style`: export `"."` and `"./default"` (with `default.d.ts`) from `package.json` for the precompiled default style function.
- `@mapsight/ui`: export `"."` from `package.json` so `import {create} from "@mapsight/ui"` resolves; `@mapsight/ui/index` keeps working. Correct the package layout table in `README.md`.
