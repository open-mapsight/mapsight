---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
"@mapsight/demos": patch
---

The view permalink plugin can keep filters in the page address, so a shared link opens the list and the map with the same filters. Each filter is off until you name its parameter:

- `tagFilterParameter: "tags"` for the chosen tags (`#tags=type:fast,slow`)
- `listQueryParameter: "q"` for the search text of the list. Visitors can type personal data, which then is in the address and in shared links.
- `timeFilterParameter: "time"` for the dates of the time filter

Links that name unknown groups or tags still work: the plugin ignores what no feature has. A link also beats a filter that the local storage plugin restores, on hydrated pages, too.

New for this, both opt-in:

- `uiState.list.showActiveFilter: true` shows a line above the list while a filter is active, with a button that resets the search text, tags and dates.
- `ShareViewButton` (`@mapsight/ui/components/map-overlay/share-view-button`) shares or copies the current address.

For plugin authors: on hydrated pages, `context.restoredStates` holds what the local storage plugins are about to restore after the first render. On other pages, `context.filtersBeforeRestore` holds the filters of the initial state without them.

`replaceTagFilter()` in `@mapsight/ui-headless/store/actions` sets all chosen tags and tag groups at once.
