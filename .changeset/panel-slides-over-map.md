---
"@mapsight/ui": patch
---

Slide the docked panel and the details bottom sheet over the map while they open and close, so that they keep moving while the page is busy.

- The panel looks and lasts the same as before. The CSS transition still sets its duration and easing and fires its events, so host styles keep working.
- During the transition the panel has its full size as an inline `min-width` or `min-height`, and the container of the map its size without the panel.
- Controls in the areas of the map overlay move along with the edge of the panel. Other content that a host places at that edge of the map moves when the transition ends.
- A transition between sizes that are not in pixels, or in a browser without `overflow: clip` and `translate`, runs as before.
