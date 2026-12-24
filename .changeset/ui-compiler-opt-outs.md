---
"@mapsight/ui": patch
---

Keep `<Instance>` and `useMapSelector`/`useMapView` working in hosts that run React Compiler over `@mapsight/ui`: plugins run again when only the children change, and a rerender picks up a new OpenLayers user projection
