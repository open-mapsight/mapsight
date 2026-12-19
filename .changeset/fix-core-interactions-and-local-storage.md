---
"@mapsight/core": patch
"@mapsight/lib-redux": patch
---

Fix feature-interaction event option overrides (such as Shift+click multi-select), remove deleted OpenLayers interactions and controls from the map, clear all features in `ModifyInteraction` and `TranslateInteraction` `removeAllFeatures()`, and fix `createStorage` local-storage initialization, SSR safety, and corrupt-JSON handling.
