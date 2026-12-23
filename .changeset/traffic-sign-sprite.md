---
"@mapsight/traffic-style": patch
---

Show the classic traffic signs (`stau`, `ampel`, `baustelle`, `parkhaus`, `ort` and others) again. The compiled styles asked for `sprite.png`, which the package does not contain, so these signs were invisible.

The sprite file name now comes from `$MAPSIGHT_TRAFFIC_STYLE__SPRITE_PATH`. It is still loaded from `imagesUrl`. If you copied a sprite to `sprite.png` as a workaround, serve the file under its original name as well.
