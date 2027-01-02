---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
---

Add the hook `useAppView()` for host controls that enlarge the map or return to the page. It returns the current `view`, `isOverlay` (the map covers the page) and `toggleView()`, which does the same as the built-in button. Import it from `@mapsight/ui/hooks/useAppView`. Without React, dispatch `toggleView()` from `@mapsight/ui/store/actions` to the `store` that a plugin gets in `afterCreate`.
