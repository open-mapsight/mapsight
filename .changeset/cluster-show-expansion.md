---
"@mapsight/core": minor
"@mapsight/traffic-style": minor
---

Add the opt-in `showExpansion` option to `clusterFeaturesOptions`. A selected cluster is replaced with its features at once, so that the zoom pulls them apart. The area they cover appears below them and fades out shortly after the zoom. With `prefers-reduced-motion`, and while the map has visible keyboard focus, the area stays until the user zooms or selects something else.

`features/cluster` styles the area. Set `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_FILL_COLOR` and `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_STROKE_COLOR` to change its colors. Vector styles that do not use `@mapsight/traffic-style` need a rule for `[clusterExpansionArea]`.
