---
"@mapsight/ui": patch
---

Stop reading refs during render. The map size now also updates after a panel's first transition, list cycling scrolls to the selected dot on mount, the sticky header follows height changes immediately, and tooltips no longer re-attach the trigger's ref on every render. List rows no longer preserve a `focus-visible` class added by the focus-visible polyfill; use the native `:focus-visible` selector.
