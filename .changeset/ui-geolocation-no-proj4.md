---
"@mapsight/ui": patch
---

Use `lonLatToWebMercator` from `@mapsight/ui-headless/helpers/geo` instead of `proj4` in `UserGeoLocationButton`, removing `proj4` from standalone overlay bundles and keeping polar latitudes finite.
