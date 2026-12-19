---
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
"@mapsight/lib-redux": patch
"@mapsight/lib-ol": patch
---

Eliminate unbounded selector and path-pattern caches, optimize feature grouping and list-info checks, and avoid redundant geometry derivation (plus opt-in `shareStyles`) in cached OpenLayers style functions.
