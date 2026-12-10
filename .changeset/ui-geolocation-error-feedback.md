---
"@mapsight/ui": patch
---

Explain failed location requests. The map's location button shows a distinct error icon and the reason (for example, location access blocked) in an `AsyncStatusIndicator` card, and the existing announcement now names that reason instead of a generic failure. Sorting a list by device location shows the same reason inline. Adds styles for the `overlay` variant of `AsyncStatusIndicator`.
