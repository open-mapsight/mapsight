---
"@mapsight/ui": patch
---

Drop `focus-trap-react` in favor of React Aria `FocusScope` across `FilterToggleControl`, `LayerSwitcherOverlay`, and `AppWrapper`, fix the layer-switcher trigger toggle, add accessible dialog naming to `ShareFeatureLinkModal`, respect `prefers-reduced-motion` in `scrollToElementTop`, and replace the symbolic `"?"` text on the `PointInputControls` help button with a decorative SVG icon for WCAG 2.5.3 Label in Name compliance.
