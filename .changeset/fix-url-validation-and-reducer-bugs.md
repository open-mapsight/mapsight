---
"@mapsight/vector-style-compiler": patch
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
---

Harden URL scheme validation (`detailsUrl`, `permanentLink`, `OutboundLink`), close CodeQL prototype-pollution alert in `deepExtend`, guard SSR `window` access in `piwik`, and fix `reduceSetGroupVisible` (`[]` → `{}`) and `mapAndListVisible` selector bugs.
