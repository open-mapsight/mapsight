---
"@mapsight/maplibre": minor
"@mapsight/ui-headless": minor
"@mapsight/ui": patch
---

Add shared MapLibre layer and camera support and an optional GL JS renderer. Use shared headless navigation defaults for camera commands, feature fits and the show-on-map action. Preserve the concrete WMS projection type so a layer with a string projection can be passed directly to the headless map builder.
