# View permalink plugin

`@mapsight/ui/plugins/browser/view-permalink` keeps the map view and the visibility of
layers in the page address, so a copied link reopens the same view. It is opt-in and
not part of the default browser plugins. If you turn it on, the address also holds the
[filters](#filters).

```ts
import {create} from "@mapsight/ui";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import createViewPermalinkPlugin from "@mapsight/ui/plugins/browser/view-permalink";

const viewPermalink = createViewPermalinkPlugin();

create(container, styleFunction, config, {
	plugins: [...createDefaultPlugins(), ["viewPermalink", viewPermalink]],
});

// The plugin lifecycle has no teardown phase: call this when the instance goes away.
viewPermalink.destroy();
```

## URL format

```
https://example.org/page#map=12.5/52.26471/10.52368&layers=base,parks
https://example.org/page#map=12.5/52.26471/10.52368/45
```

| Parameter | Value                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------- |
| `map`     | `zoom/lat/lon[/rotation]`. WGS84 degrees, zoom with 2 decimals, coordinates with 5 by default. |
| `layers`  | Comma-separated ids of the visible tracked layers. Ids are percent-encoded.                    |

Further parameters hold the [filters](#filters) if you enable them.

`rotation` is the clockwise angle in degrees and only appears when it is not zero. An empty
`layers=` means every tracked layer is hidden. Other parameters in the hash or query are
never touched. Longitudes of repeated worlds are written in the range −180…180.

### How values are read

Each parameter value is percent-decoded **once, as a whole**, and `+` counts as a space (the
query serialisation of `URLSearchParams`). For `layers` the decoded text is then split on
commas. A router that round-trips the address can therefore re-spell it without changing its
meaning: `layers=base,parks`, `layers=base%2Cparks` and `map=12%2F48%2F11` are read like
their plain forms, and an id such as `50%` is written `50%25`.

Because the comma is the separator, **a layer id that contains a comma cannot be represented.**
Such layers are never tracked: they are not written, and an address never changes their
visibility. Empty ids are treated the same way.

## Filters

Filters are not part of the address by default. Give a parameter a name to turn it on:

```ts
createViewPermalinkPlugin({
	tagFilterParameter: "tags",
	listQueryParameter: "q",
	timeFilterParameter: "time",
});
```

```
https://example.org/page#map=…&layers=…&tags=type:fast,slow&q=station&time=2026-07-01/2026-07-31
```

| Option                | Filter                                  | Value                                                |
| --------------------- | --------------------------------------- | ---------------------------------------------------- |
| `tagFilterParameter`  | Tags chosen in the tag switcher         | `group:tag,tag;group:tag`                            |
| `listQueryParameter`  | Text in the search field above the list | The text                                             |
| `timeFilterParameter` | Dates of the time filter                | `from/to`. One of them can be missing: `2026-07-01/` |

> **Privacy:** With `listQueryParameter`, everything that visitors type into the search field is in the
> address. It also gets into shared links, the browser history and possibly your web statistics, and with
> `location: "search"` into the logs of the server. Visitors can type names or other personal data. Only
> turn it on where that is acceptable.

- **Start state.** This is what the filter is without the address: what the local storage plugin has stored
  in the browser, otherwise the state from the server or your configuration. A link beats both, in any
  order of the two plugins and also on a hydrated page.
- **Only what differs.** A filter is left out of the address if it is the same in the start state and in the
  state from the server or your configuration, because everyone gets it anyway. If the visitor turns such
  a filter off, the parameter is empty (`tags=`).
- **Stored filters.** A filter that comes from the visitor's browser is in the address right from the start,
  because nobody else has it. A shared link therefore shows what the visitor sees. If the local storage
  plugin comes before this one, it also stores the filters of a link for the next visit. If it comes after
  this one, it stores a filter only when the visitor changes it.
- **A missing parameter** stands for the start state. A link without `tags` on the same page, and Back
  and Forward, therefore reset the tags. The same goes for a value that is malformed or too long. Plain
  anchors, which are a hash without a `=` such as `#content`, leave the filters as they are, even if an
  anchor has the name of a parameter.
- **Visible filters.** Offer the control of each filter that you enable, so that visitors see what a link
  has set and can change it. `uiState.list.showActiveFilter: true` also shows a line above the list
  that says that a filter is active, with a button that resets all of them. This helps if a link leaves
  no entry in the list, or if the tag switcher is behind a button (`list.tagSwitcherControl`).
- **Search text.** It is read without spaces around it and does not count as a search in your analytics.
  If a link, Back or a reset changes the filters, the search field drops what the visitor is still typing.

### Tags

In a group or tag name, `~` stands before each of the characters `~ , : ; /`. The tag `a,b` of the group
`8:00` is `8~:00:a~,b`. The value is then percent-encoded as a whole, like the other parameters.
Umlauts, spaces, percent signs and empty names need nothing else. If you build links yourself,
escape the names first and then use `encodeURIComponent()`.

- `*` as a tag stands for a group that is switched on as a whole (`tagSwitcher.toggleableGroups`). A tag with
  the name `*` is `~*`.
- The groups belong to the source of the tag switcher (`tagSwitcher.featureSourceId`, otherwise the source of the
  tag filter or the list). Groups of another source start with its id: `events/type:music`.
- Groups and tags that no feature has are ignored, because they would hide everything. If the features
  load later, this is decided when they are there. For a combined source, that is when each of its
  members has loaded or failed. The address stays as it is until the visitor changes something.

### Dates

A date without a time means the whole day in UTC: `2026-07-01/2026-07-01` is one day. Otherwise, use
ISO 8601 with a time zone (`2026-07-01T08:00Z/`). Values that are no dates, such as `2026-02-30/`, are
ignored, and so are ranges that end before they start. Neither gets into the address either.

## Share button

`ShareViewButton` shares the address of the page through the share menu of the device. Where there is
none, it opens a dialog with the link and a button to copy it. It is not shown by default. For
example, place it on the map:

```tsx
import ShareViewButton from "@mapsight/ui/components/map-overlay/share-view-button";

create(container, styleFunction, config, {
	components: {
		MapOverlayTopLeft: ({fallback}) => (
			<>
				{fallback}
				<ShareViewButton />
			</>
		),
	},
});
```

`className` replaces the look of a map button; the label is then always visible. `getUrl` returns another address, for example that of the
host page if the map is in an iframe.

The button only shares what is in the address. Use it together with this plugin.

## Behaviour

- **Startup.** Right after the store exists, and before anything is mounted, the linked view
  and the layer visibility are applied to the state and the map. The map opens there instead
  of animating from the configured view. Only state named in the address is overridden.
- **Server-rendered pages.** The hydration snapshot (`context.serverState`) is captured
  before the plugin runs, so it holds the configured view, exactly as without the plugin;
  the linked view is applied afterwards. Components that render view values hydrate against
  the server's values and update to the linked ones right after. Layer visibility and filters
  behave the same way.
- **Layers.** With a `layers` parameter, tracked layers listed become visible and tracked
  layers not listed become hidden. Untracked layers are never touched, unknown ids are
  ignored and nothing is created from the address. The "only one base layer visible" rule of
  `@mapsight/core` applies: when the list names several tracked base layers, **the first one
  listed wins** and the others count as not listed. A switch to a tracked base layer is
  skipped if it would hide a visible untracked base layer.
- **Marker links.** A valid view parameter wins over a marker link (`#lm=…` of the share
  position link plugin): the marker is still placed, but the map is neither recentred nor
  zoomed. Without a usable view parameter (missing, malformed, out of range or disabled via
  `viewParameter: false`) the marker link behaves as before. The order of the two plugins in
  the plugin list does not matter. The view plugin tells the others through
  `context.initialViewFromAddress`, which plugins that move the map at startup can check.
- **Writing.** Changes of the view, the layers and the filters are written after a debounce with
  `history.replaceState`, never as new history entries, and only when the state changed and
  the address does not already say the same. All parameters are written together. A layer
  list that cannot be represented (an id with a comma, or more than 4096 characters once
  encoded) is skipped: the `layers` parameter keeps its previous value and is written again
  as soon as the list fits. The same limit applies to each filter.
- **Strict parsing.** Malformed or out-of-range values (zoom outside 0–28 or the configured
  view limits, latitude beyond ±90, longitude beyond ±180, unparsable numbers) are ignored,
  never clamped to a different place. Everything the plugin writes is accepted again when
  read.
- **Following.** Later `hashchange` and `popstate` events apply a changed address to the map
  (without animation, taking effect immediately), unless the address already holds what the
  plugin last read or wrote, in whatever percent-encoding. Back and forward reconcile the
  destination even when the permalink parameters match the previous entry. Traversal drops
  pending writes. Notifications within the adapter's write or its deferred commit are ignored.
- **Feature deep links.** Permalink writes update only the address. The default adapter
  preserves the history entry's state. Explicit feature navigation via history still
  applies. Back and forward prefer the configured query parameter over the entry's stored
  ID and re-enable query cleanup for that entry. Preselection cleanup stores its own
  selection separately from the current details selection, including when details are
  closed. Back and forward can then restore both. A feature ID can be selected
  before any source supplies it. A details view should handle unresolved IDs.
- **Server.** The plugin does nothing without a `window`. The server never receives the hash. With
  `location: "search"` it does receive the parameters, but the plugin does not apply them there
  either: the server renders the start state for the view, the layers and the filters.
- **Teardown.** The plugin lifecycle has no teardown phase. `destroy()` removes the listeners
  and subscriptions and cancels a pending write; call it when the instance goes away. It is
  safe to call more than once, and the plugin does nothing afterwards.

## Options

All options are optional.

| Option                 | Default                     | Description                                                                                                                                                                                                                                          |
| ---------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mapControllerName`    | `"map"`                     | Map controller to read and drive.                                                                                                                                                                                                                    |
| `viewParameter`        | `"map"`                     | Parameter name for the view. `false` disables the view.                                                                                                                                                                                              |
| `layersParameter`      | `"layers"`                  | Parameter name for the layers. `false` disables the layers.                                                                                                                                                                                          |
| `tagFilterParameter`   | `false`                     | Parameter name for the tag filter. See [Filters](#filters).                                                                                                                                                                                          |
| `listQueryParameter`   | `false`                     | Parameter name for the search text of the list. Visitors can type personal data: see [Filters](#filters).                                                                                                                                            |
| `timeFilterParameter`  | `false`                     | Parameter name for the dates of the time filter.                                                                                                                                                                                                     |
| `location`             | `"hash"`                    | `"hash"` or `"search"`: where the parameters are stored.                                                                                                                                                                                             |
| `trackedLayers`        | layers shown in a switcher  | Array of layer ids or a `(id, layer) => boolean` predicate. The default tracks layers with `metaData.visibleInLayerSwitcher` or `visibleInExternalLayerSwitcher` that are neither `lockedInLayerSwitcher` nor derived through `visibleWhenLayerIds`. |
| `debounceMs`           | `250`                       | Delay before state changes are written.                                                                                                                                                                                                              |
| `precision`            | `5`                         | Decimals for latitude and longitude (0–10).                                                                                                                                                                                                          |
| `adapter`              | `window.location` + history | `An address reader and writer` for hosts whose router owns the address. See below.                                                                                                                                                                   |
| `followAddressChanges` | `true`                      | Apply later `hashchange` / `popstate` address changes.                                                                                                                                                                                               |

### Custom adapter

`read()` returns the parameter string of the configured location including its leading `#`
or `?` (empty when there is none). `write(next)` receives the complete next string in the
same form, with unrelated parameters preserved, and should replace the current history
entry. If the adapter defers the history mutation, call the supplied `commit` callback
around that mutation when it runs. Its argument is the address with the latest unrelated
parameters preserved. The callback lets the plugin discard commits superseded by a view
change or traversal, and keeps the write from triggering feature navigation. Synchronous adapters can
ignore the callback. With an adapter the plugin still listens to `hashchange` / `popstate` on `window` to
notice address changes; set `followAddressChanges: false` if the host applies them itself.

```ts
createViewPermalinkPlugin({
	location: "search",
	adapter: {
		read: () => router.currentSearch(),
		write: (_next, commit) => {
			queueMicrotask(() =>
				commit((latest) => router.replaceSearch(latest)),
			);
		},
	},
});
```

## Limitations

- Links use WGS84 longitude and latitude. Mapsight constructs the view in `EPSG:3857`,
  and the plugin uses the active OpenLayers user projection for public view coordinates
  when one is set, for example by `useGeographic()`.
- Layer ids that contain a comma (or are empty) are never tracked, and a list of visible
  layers longer than 4096 characters once encoded is not written (see above).
- Hosts that render view values server-side see the configured view in the server markup and
  the linked one only after hydration. A list with a filter from a link shows all entries
  until then.
- If several maps on a page keep their filters in the address, give each one its own parameter names.
- Writes use `history.replaceState(history.state, …)`, so state set by other plugins stays
  on the entry.
