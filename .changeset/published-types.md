---
"@mapsight/core": patch
"@mapsight/ui": patch
"@mapsight/ui-headless": patch
---

Install the type packages that the published types need: `@types/geojson`, `@types/lodash`, `@types/react-modal` and `@redux-devtools/extension` (types only, nothing of it ends up in your bundle). Without them, GeoJSON types silently became `any`, and TypeScript projects that check libraries (`skipLibCheck: false`) did not compile.

`@types/react-redux` is no longer installed, because `react-redux` 9 has its own types. If you installed `@redux-devtools/extension` only for `@mapsight/core`, you can remove it.
