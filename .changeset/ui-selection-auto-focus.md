---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
---

Set `uiState.featureSelectionInfo.autoFocus: false` to keep the focus where it is when a place is selected. Use it if your own controls select places, for example a "Next" button: until now, the focus moved to the details or the list entry with each click. The page does not scroll away from the focused control either. Give these buttons `tabIndex={0}`, because Safari does not focus them on click otherwise, and say in an element with `role="status"` which place is selected. The default stays `true`.
