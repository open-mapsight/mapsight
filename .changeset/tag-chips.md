---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
---

Show the tag filter as chips with `tagSwitcher.display: "chips"`. Each chip shows how many features are left if its tag is chosen too, and `tagIcons` adds an icon per tag. For custom controls, `useMatchingTagCounts` and `countMatchingFeaturesPerTag` return the numbers. Tags that lead to no feature are missing from the result. `MapsightIcon` draws a plain pictogram in the text colour with `inheritColor`.
