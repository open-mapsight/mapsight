---
"@mapsight/a11y-audit": minor
---

The `map` check now also audits a spatial explorer found with `map.spatialNavigation` (Mapsight preset: `[data-ms3-spatial-nav-visible]`): Home and arrow keys must change `data-ms3-spatial-nav-current` (`map/spatial-nav-move`), each key press must change a polite live region (`map/spatial-nav-announcement`), focus must stay in the explorer (`map/spatial-nav-focus`) and return to it after Enter and Escape (`map/spatial-nav-focus-return`). Adds manual test `MAN-SR-05` and exports `SPATIAL_NAVIGATION_ATTRIBUTES`.
