---
"@mapsight/core": patch
"@mapsight/ui": patch
---

Accept jsdom 31 as well as jsdom 30 for the optional `jsdom` peer dependency (`^30.1.3 || ^31.0.1`). jsdom 31 draws `<canvas>` through the optional `@napi-rs/canvas` package instead of `canvas`, so hosts that move to jsdom 31 and render OpenLayers maps inside it need `@napi-rs/canvas` installed.
