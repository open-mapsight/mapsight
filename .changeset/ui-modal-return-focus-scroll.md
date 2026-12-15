---
"@mapsight/ui": patch
---

Closing a `Modal` or `ShareFeatureLinkModal` no longer scrolls the page: focus returns to the opener with `preventScroll`. The page jumped when the opener was close to the edge of the window, for example the legend button at the bottom of a map. Pass `preventScroll={false}` to `Modal` for the old behavior.
