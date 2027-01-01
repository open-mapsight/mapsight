---
"@mapsight/ui": major
---

Make the shared surfaces and buttons the only look: tool overlays, modals, native and popover dialogs, the layer switcher, search results, the filter panel, the list options popover, the map point menu, the place actions and tooltips always take it from the surface and button primitives and their `--ms3-*` tokens. Remove `$ms3-future-v8-unifiedSurfaces` and the `focus-ring.ring-or-legacy` Sass mixin, together with the 7.x close button tab (`reset.svg`, 42 × 34), the drawn feature selection info close button and each component's own button, border, shadow and focus styles.

Internal buttons (close buttons, tool actions, link share, list options reset, place actions copy, point input) render the `Button` component, so they carry `ms3-button ms3-button--{variant}` next to their existing class. That class only adds layout now: host markup that uses it needs `Button` or the `ms3-button` classes too. The link share icon is drawn in `currentColor`, and map point menu rows use `--ms3-menu-item-background-hover` instead of the undocumented `--ms3-map-point-menu-hover`.

Follow the [v7 to v8 upgrade guide](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/UPGRADE_TO_UI_V8.md#shared-surfaces-and-buttons) to remove host overrides written against the 7.x look.
