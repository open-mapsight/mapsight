---
"@mapsight/core": minor
---

`getGeolocation(options, onResult)` accepts an optional callback for each request. Only the latest request updates shared state, but each callback receives its own WGS84 `{longitude, latitude}` or `{error}`. The `GeolocationResult` type is exported from `@mapsight/core/lib/user-geolocation/actions`. Synchronous browser failures now report `ERROR_UNKNOWN`.
