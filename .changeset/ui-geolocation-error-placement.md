---
"@mapsight/ui": patch
---

Show the reason for a failed location request beside the location button, so the map controls above it stay in place. The card no longer shrinks with the host's root font size, which let its text run under the close button. `UserGeoLocationButton` now renders its button inside a `ms3-map-overlay__button-row` element.
