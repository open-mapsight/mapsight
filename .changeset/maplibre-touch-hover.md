---
"@mapsight/maplibre": patch
"@mapsight/ui-headless": patch
---

A tap on a MapLibre map in the browser now uses the `touch` selection of the layer, as on OpenLayers maps. Before, it used `mousedown`, and the tapped feature stayed highlighted. Layers without a `touch` selection still use `mousedown`.

The default style now also colors a clicked feature if `mousedown` and `touch` select under different names.

`bindMapRenderer()` removes the highlight of the pointer if its layer is hidden or the map is removed.
