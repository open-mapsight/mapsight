---
"@mapsight/core": patch
---

Hovering or selecting a feature on an OpenLayers map no longer reads, filters and clusters all features of every layer again. Only the features that are or were selected, and the clusters around them, get their new state. A layer that contains none of them is not drawn again.
