---
"@mapsight/core": minor
"@mapsight/ui": patch
---

Open and close the details panel without flicker or judder of the map.

- Draw a map resize in the same frame. The map no longer shows a blank strip or an off-centre canvas for one frame while its container changes size.
- Draw the map once instead of in every frame while the docked panel or the details bottom sheet animates. `MapController.holdSize()` keeps the map at a fixed size for the duration of such an animation.
- Keep the selected place in the visible part of the map while the panel opens. The bottom sheet covers the map and moves it only as far as the selected place needs; closing it uncovers the map without moving it.
