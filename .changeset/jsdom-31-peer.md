---
"@mapsight/core": patch
"@mapsight/ui": patch
---

Raise the optional `jsdom` peer dependency to `^31.0.1`. jsdom 31 provides `<canvas>` support through the optional `@napi-rs/canvas` package instead of `canvas`; hosts that render OpenLayers maps inside jsdom need `@napi-rs/canvas` installed.
