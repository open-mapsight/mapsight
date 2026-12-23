---
"@mapsight/core": patch
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
---

The list stays on a page that exists. Before, a list built with `createFeatureListSelector()` or `usePaginatedFilteredFeatures()` was empty if a filter left fewer pages than the current one.

If a visitor switches off the layer that fills the list, the list is now empty and shows "no list selected". Before, it kept the entries of that layer.
