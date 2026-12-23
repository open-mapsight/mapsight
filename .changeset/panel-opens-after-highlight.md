---
"@mapsight/core": patch
"@mapsight/lib-ol": patch
"@mapsight/ui": patch
---

React to a selection at once and open the details panel more smoothly on slow devices.

- Highlight the selected place first, then render and open the docked panel or the details bottom sheet. The map no longer has to redraw while the panel starts to move.
- Move the focus into the details after their first paint, about two frames later than before. Details that replace others still take the focus at once.
- `MapController.holdSize()` accepts the space that the map will lose as `padding`. Fits then start during the hold and aim at the space that remains.
- `skipIfInView` takes the padding of the view into account, like the fit itself does.
