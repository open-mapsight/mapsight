---
"@mapsight/ui": minor
---

`UserGeoLocationButton` waits for a successful request before centering, accepts zero coordinates and ignores double taps. An unanswered request can be retried after 10 seconds. A denied request no longer causes a later background update to move the map. Pass `positionOptions` to configure the browser request or `onLocate` to handle the returned longitude and latitude instead of centering.
