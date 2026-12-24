---
"@mapsight/ssr-sidecar": minor
---

The sidecar now answers `504 RENDER_TIMEOUT` if the product module does not return in time. Before, such a request stayed open until the client gave up. The limit is 75 seconds, so that a page whose data is missing after the 60 seconds of `renderAsync()` still arrives. Change it with `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`, or set it to `0` for no limit.

`render()`, `renderEnvelope()` and `renderOgImage()` get `{signal}` as second argument. The signal aborts at the timeout. If your functions already have an optional second parameter of their own, check that this does not get in the way.
