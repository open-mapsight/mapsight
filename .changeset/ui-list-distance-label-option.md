---
"@mapsight/ui": minor
---

Add the opt-in `uiState.list.distanceLabel` option. When `true`, `FeatureList` renders the built-in `DistanceLabel` for each standard list item, so apps that mount the default `App` can show distances to the user's geolocation without replacing the list (legacy `overrideListHtml` rows bypass the distance slot). Labels appear only once a position is known; the option never requests one. An explicit `itemDistanceLabelAs` prop, including `null`, still takes precedence.
