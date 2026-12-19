---
"@mapsight/ol-bitmap": patch
---

Support TMS `{-y}` and `{a-c}` / `{0-3}` subdomain range templates in `tilePathPatternForTemplate`, preserve the initial `view.projection` across reused `render()` calls without leaking per-call overrides, scale output PNG dimensions by `pixelRatio`, and clear pending `respawnTimer` handles before rescheduling in the worker pool.
