---
"@mapsight/ui": patch
---

Keyboard focus no longer gets lost when a phone user switches between list and map. Returning to the list focuses the entry that opened the details, and opening the map with the toggle button focuses the map view.

`data-ms3-list-nav` on list entries now holds the feature id. Hosts that render their own entries can set it too; otherwise focus returns to the first entry.
