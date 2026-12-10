---
"@mapsight/ui": minor
---

Add shared surface and button primitives, so a host restyles tool overlays, dialogs, popovers, panels, menus and tooltips through a few tokens instead of overriding each component.

- New `Button` component (`@mapsight/ui/components/button`) with the variants `primary`, `secondary`, `quiet`, `icon` and `close`. `type` defaults to `"button"`. The close × is a mask filled with `currentColor`, so it follows the text colour, hover and forced colours.
- New classes `.ms3-button--{primary,secondary,quiet,icon,close}` and `.ms3-surface` with `__header`, `__title`, `__close`, `__body`, `__footer`, `__menu-item`, `--tooltip`, `--modal`, plus `.ms3-surface-backdrop`, and the Sass mixins `mixins/surface`, `mixins/button` and `mixins/focus-ring`.
- New tokens: `tokens` emits `--ms3-focus-ring-color`, `--ms3-focus-ring-width`, `--ms3-focus-ring-offset` and `--ms3-surface-shadow`. Optional overrides: `--ms3-surface-radius`, `--ms3-surface-border`, `--ms3-button-primary-background`, `--ms3-button-primary-background-hover`, `--ms3-button-primary-color`, `--ms3-control-border-color`, `--ms3-menu-item-background-hover`, `--ms3-menu-item-color-hover`, `--ms3-tooltip-color` and `--ms3-tooltip-shadow`.
- New future flag `$ms3-future-v8-unifiedSurfaces`: the existing overlays, their close and action buttons, menu rows and tooltips take their look from the primitives. Without it the default look is unchanged. The defaults meet WCAG 2.1 AA contrast at rest and on hover, give every button a 36 px target, and draw the focus ring inside where an element sits flush with a clipping container.
- Focus fixes without the flag: `.ms3-dialog-close-button` gets a 3 px focus ring drawn inside instead of the browser default, the feature selection info close button gets a visible focus ring, a focused `aria-disabled` tool action fades its colours instead of its opacity, so its focus ring keeps 3:1 contrast, and the existing `#005fcc` focus rings read the new `--ms3-focus-ring-*` tokens.
- `PopoverDialog` now always has the class `ms3-popover-dialog`, next to the host's `className`.
