---
"@mapsight/maplibre": patch
---

Sync programmatic animated camera targets into Redux view state before `moveend` so rapid consecutive zoom steps and mid-fit zoom adjustments advance from the pending target instead of stale pre-animation zoom.
