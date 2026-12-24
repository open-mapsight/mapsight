---
"@mapsight/ui": minor
---

`renderAsync()` no longer waits forever for a data server that does not answer. After 60 seconds, the page renders with the data that is there, and the browser loads the rest. Set `awaitTimeoutMs` on `renderAwaitListFeatureSourcesLoaded` and `renderAwaitFeatureDetailsLoaded` in `createDefaultPlugins()` of `@mapsight/ui/plugins/server-defaults` for a shorter time, or `0` for no limit.

- When `renderAsync()` ends, also because a plugin failed, the server aborts a running request for feature details.
- The dehydrated state keeps `isLoading: true` for feature sources that did not finish. The browser shows them as loading and loads them, even if the list is hidden. Before, `nodeEmbed` cleared the flag.
- Several embeds can use the same array of server plugins at the same time. Before, their renders waited for each other's data.
- If `renderAsync()` is called again while an earlier call still waits, the earlier one stops waiting and returns the page with the data that is there.

If you cache server-rendered fragments, clear that cache with this update. Otherwise, a page can log a hydration error once and render again in the browser.
