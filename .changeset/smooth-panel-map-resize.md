---
"@mapsight/core": minor
"@mapsight/ui": patch
---

Open and close the details panel without flicker or judder of the map.

- Draw a map resize in the same frame. The map no longer shows a blank strip or an off-centre canvas for one frame while its container changes size.
- Draw the map once instead of in every frame while the docked panel or the details bottom sheet animates. `MapController.holdSize()` keeps the map at a fixed size for the duration of such an animation.
- Keep the map in place while the panel covers or uncovers it, instead of moving both at once. A fit or centring that the selection requests starts after a panel on the left has opened, and along with a panel at the bottom. As before, a fit skips places that are already in view.
