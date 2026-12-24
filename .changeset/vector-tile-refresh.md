---
"@mapsight/core": patch
---

The options `timer` and `doRefresh` of a `VectorTileSource` now work. Before, they were ignored if they came from the layer configuration, so the tiles were loaded only once. **If your configuration contains both, the map now requests its visible tiles again in that interval.** OpenLayers removes the shown tiles when it reloads them, so such a layer can flicker, or stay empty while its server is down. Remove the two options if you do not want that.

The interval starts when the map asks for tiles. Hidden pages, hidden layers and unmounted maps request nothing. The source waits longer if all tiles fail, and keeps the shown tiles while the browser is offline. It stops when `timer` or `doRefresh` is switched off or removed, or when no layer uses it any more.
