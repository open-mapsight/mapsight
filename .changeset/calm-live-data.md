---
"@mapsight/core": minor
"@mapsight/ui-headless": minor
"@mapsight/ui": minor
"@mapsight/react-native": patch
"@mapsight/demos": patch
---

Calmer live data for feature sources with `doRefresh` and `timer`:

- **Longer waits after errors.** After each failed refresh, a source waits twice as long as before, up to eight times the interval but at most five minutes (or one interval, if that is longer), plus a random part of up to 20 percent. It follows `Retry-After` for the status codes 429 and 503. The first success brings back the normal interval. This needs no setting. A source can therefore recover later than before, at most by five minutes and the random part unless the server asks for more. `load(…, {forceRefresh: true})` still asks at once.
- **Changes take effect at once.** A new `timer` applies to the running wait, and a new URL no longer waits for the answer of the old one. A source that is switched off with `doRefresh: false` continues when it is switched on again, also after a long time. As before, it needs a new `load()` if something loaded it in between.
- **Pause in hidden pages.** Set `pauseWhenHidden: true` on a source to stop refreshing in background tabs. If a refresh is due when the visitor comes back, it starts at once. Without the setting, sources keep refreshing as before.
- **Age of the data.** Set `staleAfter` (milliseconds) on a source to show a small line on the map: "Data loaded: 14:05", and "Data may be out of date" once the last successful load is older than that. Screen readers announce only the change between the two. Replace the line with the component slot `MapOverlayDataAge`, or build your own with the hook `useDataAge()`.

`xhrJsonRefreshing(url, timer, {pauseWhenHidden, staleAfter})` accepts the new settings. The state of a source has a new field `loadedAt`. Unlike `lastUpdate`, it does not change with edits. Development builds warn about settings that have no effect.
