---
"@mapsight/ui": patch
"@mapsight/ui-headless": patch
---

Two options of `create()`, `browserEmbed()` and `<Instance>` now work. Until now, they were accepted, but ignored:

- `appChannelListeners` calls your listeners for events of the app. With `<Instance>`, this last worked before `@mapsight/ui` 7.8.0.
- `topOffsetForView` is a function that gets the view and returns the height in px that your page covers at the top of the window, for example with a sticky header. The list header sticks below it.
