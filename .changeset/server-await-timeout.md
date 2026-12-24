---
"@mapsight/ui": minor
---

`renderAsync()` no longer waits forever for a data server that does not answer. After 60 seconds, the page renders with the data that is there, and the browser loads the rest. Set `awaitTimeoutMs` on `renderAwaitListFeatureSourcesLoaded` and `renderAwaitFeatureDetailsLoaded` in `createDefaultPlugins()` of `@mapsight/ui/plugins/server-defaults` for a shorter time, or `0` for no limit.
