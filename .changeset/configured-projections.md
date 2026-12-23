---
"@mapsight/core": patch
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
---

`projections` in the config now works. Each entry is `[code, definition]` with a proj4 string, for example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`. Before, Mapsight ignored the setting, and hosts had to call `proj4.defs()` and `register()` themselves. That still works.

A code without a definition, such as `["EPSG:25832"]`, now logs a warning if proj4 does not know it.
