---
"@mapsight/ui": minor
---

Add an opt-in bottom sheet for feature details in the default app's map-only view. Set `uiState.featureSelectionInfo.mapOnlyPresentation` to `"bottomSheet"` to replace the fixed panel below the map with a resizable `BottomSheet` that has a drag handle; `bottomSheetSnaps` sets its heights as fractions of the viewport (default `[0.5, 0.8]`). The default `"panel"` keeps the current layout. The new `FeatureSelectionSheet` component is exported from `@mapsight/ui/components/feature-selection-sheet`.
