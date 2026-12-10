---
"@mapsight/ui": minor
---

Add `fullScreen` to `NativeDialog`: an opaque dialog from edge to edge, for example for search on phones. Its panel keeps to the visual viewport, so the on-screen keyboard and the browser's toolbars never cover it, and the page behind does not scroll. Dismissing it returns the page to where it was scrolled when it opened; closing it through `isOpen` leaves the page as it is. The layout ships in `scss/blocks/_native-dialog.scss` (included in `default.scss`). The new `useVisualViewportFit` hook is available on its own. `NativeDialog` now also has the classes `ms3-native-dialog`, `ms3-native-dialog__panel` and `ms3-native-dialog__body`; the body wraps the children.

`useNativeDialog` no longer lets `showModal()` focus an `autofocus` element itself: it focuses that element right after `showModal()`, with `preventScroll`. In iOS Safari the dialog was drawn shifted while the on-screen keyboard came in, because WebKit scrolled the page to reveal the field.
