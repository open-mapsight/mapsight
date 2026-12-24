---
"@mapsight/core": patch
---

The options `timer` and `doRefresh` of a `VectorTileSource` now work. Before, they were ignored if they came from the layer configuration, so the tiles were loaded only once. **If your configuration contains both, the map now requests its visible tiles again in that interval.** Remove them if you do not want that.

The interval starts when the map asks for tiles. Hidden pages, hidden layers and unmounted maps request nothing. The source waits longer if all tiles fail, keeps the shown tiles while the browser is offline, and stops when `doRefresh` is switched off.
