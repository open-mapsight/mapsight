---
"@mapsight/ui": minor
---

Add your own header, footer and columns to the built-in app. Put components into `createOptions.components`:

- `AppHeader` and `AppFooter` stand above and below the app in every view. They stay visible and usable while the map covers the page, where a header on the page is out of reach.
- `SidebarLeft` and `SidebarRight` stand beside the list, or above and below it on phones. They get the built-in filters as `children`.

The slots on the map, such as `MapOverlayTopLeft`, are no longer marked as deprecated. They get the built-in content of their place as `fallback`: render it to add something, leave it out to replace it. `AppWrapperStart` is now deprecated in favor of `AppHeader`.

Also new for host controls:

- Give controls on the map the class `ms3-map-overlay__item`. They then take clicks and have the same distance to the edge as the built-in ones.
- The token `--ms3-marginal-width` sets the width of the columns (default `25%`).
- TypeScript knows the names and props of all slots in `createOptions.components`. If you declared slot names yourself with `declare module`, or silenced the error for them, remove that.
- Every part that you can replace has a `NonReplaceable…` export. Your component can render it to keep the built-in part.
- An error in `MapWrapper`, `MainPanelContainer`, `AdditionalContainerContent` or `MapPointContextMenu` no longer takes down the whole app.

See [Extend the built-in app](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/EXTEND_THE_APP.md).
