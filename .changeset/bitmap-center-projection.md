---
"@mapsight/ol-bitmap": patch
---

`view.projection` now accepts every projection that OpenLayers knows, and `epsg:3857` in lower case. Before, a center in any projection other than `EPSG:3857` was read as longitude and latitude, which gave an empty image or ended the Node process.

An unknown projection or an impossible center now rejects with a clear message. If a style function throws, `render()` rejects instead of ending the process.
