---
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
---

Fix `useControllableState` spurious mount `onChange`, prevent SSR `renderAsync()` hangs/watcher leaks in `render-await-feature-details-loaded`, restore `local-storage` plugin state once on hydrated renders, use `e.currentTarget` for external feature detail links, and expose an accessible labeled `<select>` in `MiniLegend`.
