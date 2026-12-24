---
"@mapsight/core": patch
"@mapsight/count-aggregator-ui": patch
"@mapsight/maplibre": patch
"@mapsight/react-native": patch
"@mapsight/traffic-style": patch
"@mapsight/ui": patch
"@mapsight/ui-headless": patch
"@mapsight/vite-count-aggregator-embed": patch
"@mapsight/vite-host-embed": patch
---

You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

`@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.
