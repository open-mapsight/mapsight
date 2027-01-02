# Embed config reference

Mapsight config is a **single serializable JSON object** passed to `create()` or `browserEmbed()`. Top-level slices map
to Redux controllers registered at startup.

For CMS hosts, config is passed **inline in the page snippet** — not baked into the JavaScript build.
See [CMS_PHP](CMS_PHP.md).

---

## Minimal valid config

```json
{
	"map": {
		"layers": {
			"base": {
				"type": "TileLayer",
				"options": {
					"source": {
						"type": "OsmSource",
						"options": {
							"url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
						}
					}
				}
			}
		}
	}
}
```

---

## Top-level slices (default `@mapsight/ui`)

| Slice               | Purpose                      |
| ------------------- | ---------------------------- |
| `map`               | Layers, view, interactions   |
| `featureSources`    | GeoJSON / API loaders        |
| `list`              | Feature list                 |
| `featureSelections` | Highlight / select state     |
| `projections`       | Projection definitions       |
| `tagFilter`         | Tag-based feature filtering  |
| `timeFilter`        | Date range feature filtering |
| `userGeolocation`   | Browser geolocation          |

The state of the interface, such as which parts are visible, is not part of this config. Set it with
`createOptions.uiState`.

---

## Common fields

### `featureSources`

```json
{
	"featureSources": {
		"events": {
			"type": "xhr-json",
			"url": "https://example.org/data/events.geojson"
		}
	}
}
```

Loader helpers live in `@mapsight/ui/config/feature/sources` (`xhrJson`, `plain`, …).

For data that changes while the page is open:

| Key               | Type    | Default | Meaning                                                                                                                    |
| ----------------- | ------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `doRefresh`       | boolean | `false` | Fetch the data again every `timer` milliseconds. After errors, the source waits longer.                                    |
| `timer`           | number  | –       | Interval in milliseconds                                                                                                   |
| `pauseWhenHidden` | boolean | `false` | Do not refresh while the page is hidden, for example in a background tab                                                   |
| `staleAfter`      | number  | –       | Show on the map when the data was loaded, and a note if that is longer ago than this. In milliseconds, longer than `timer` |

See [Live data](FEATURE_SOURCES.md#live-data).

`plain()` creates a source without a loader (`type: "noop"`) that the host fills. Pass initial GeoJSON with
`plain(featureCollection)`; it is indexed when the store is created.

An empty `plain()` source that is bound to a visible layer or list is still loaded by core. The `noop` loader
rejects, so the source ends up in the error state `no data` until the host dispatches
`setData`. To avoid it, either pass initial data (an empty collection is enough:
`plain({type: "FeatureCollection", features: []})`) or dispatch `setData` after creation (this also clears the error state).

### `projections`

OpenLayers knows `EPSG:3857`, `EPSG:4326` and UTM on WGS84. Define others here, as `[code, definition]` with a proj4
string (listed on [epsg.io](https://epsg.io)). Layers and feature sources can then use the code:

```json
{
	"projections": [
		["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]
	]
}
```

Definitions are global: all maps on the page share them.

### `map.layers`

**Basemap** (OSM, XYZ, WMS raster) and **thematic** vector layers are separate concerns. Basemap
patterns: [Ecosystem § basemaps](../architecture/ECOSYSTEM.md). GeoServer **overlay**
WMS/WFS: [OGC_LAYERS](OGC_LAYERS.md) — not the same as XYZ basemap / tile-proxy.

#### Draw order

Each layer is added to an OpenLayers layer group. The group is named by the top-level `group` of the layer definition,
else by `metaData.group`, else `"default"`. Groups are created in the order layers first need them. The controller
removes groups that are empty after a layer update. Recreating a removed group puts it at the end of the group order.

OpenLayers flattens all groups into one list (group by group, layers in the order they were added to their group) and
sorts it by `options.zIndex`. Layers without a `zIndex` count as `0`. The sort is stable, so layers with equal
`zIndex` keep the group and insertion order; group order therefore only decides between layers with the same
`zIndex`. A layer with a higher `zIndex` is drawn above one with a lower value, regardless of its group.

Selection and highlight overlays lift active features out of their source layer into a separate `VectorOverlayLayer`
drawn with the fixed `zIndex` `1000` (`Z_INDEX_OVERLAY` in `@mapsight/core`). A selected or highlighted feature is
therefore drawn above every regular layer below `1000`, even layers whose `zIndex` is higher than its source layer's.
Keep host layers below `1000`, and set `options.zIndex` explicitly wherever order matters instead of relying on the
order of the `layers` object.

#### Selection view fitting

By default, `VectorFeatureSource` attaches `MapAnimationManager` with `fitFeaturesInViewSelections: ["select"]` and
`keepFeaturesInViewSelections: ["select"]` (the resize path keeps the current zoom). Selecting a feature fits the map
view to it unless it is already inside the padded viewport (`skipIfInView: true`; default padding `[60, 100, 60, 100]`,
`maxZoom: 17`, `duration: 300`). When restoring a saved view together with a saved selection — or when a custom UI owns
camera movement — pass `fitFeaturesInViewSelections: []` (and `keepFeaturesInViewSelections: []` if resize refits are
not wanted) in `VectorFeatureSource` options.

### `list`

```json
{
	"list": {
		"featureSource": "events",
		"visible": true,
		"featureSelectionHighlight": "highlight",
		"featureSelectionSelect": "select"
	}
}
```

---

## Embed API

| API                                                  | Package export               | Role                                                        |
| ---------------------------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `create(container, styleFunction, config, options?)` | `@mapsight/ui`               | Creates the store and returns `{render}`, see below         |
| `browserEmbed(container, options)`                   | `@mapsight/ui/embed/browser` | CMS embed bootstrap; reads optional `data-dehydrated-state` |

`create()` alone shows nothing. `browserEmbed()` calls it, sets `createOptions.renderer` to
`@mapsight/ui/renderer/browser-dom` and calls `render({})`. Both need `createOptions.plugins`, for example
`createDefaultPlugins()` from `@mapsight/ui/plugins/browser-defaults`. In a React app, use
[`<Instance>`](REACT_SPA.md) instead.

`browserEmbed` options shape:

```ts
{
	styleFunction: MapsightStyleFunction;
	baseMapsightConfig?: Partial<MapsightConfig>;
	createOptions?: CreateOptions;
}
```

Preset factories in host apps (e.g. `simpleMap()`) return this object. The stable CMS `embed.js` entry re-exports
`browserEmbed` and pulls in stylesheet side effects — see [
`starters/mapsight-host-starter`](../../starters/mapsight-host-starter).

### `createOptions.future`

Opt into the next major’s behavior without changing today’s default. Flags are booleans (`true` means next-major
behavior now; omitted or `false` keeps current behavior). Names look like `v8_*` and are removed when that major
ships. See [Decision 012](../architecture/decisions/012-future-flags-for-next-major-ui.md).

```ts
createOptions: {
	future: {
		v8_ariaControlTooltip: true,
		v8_listSearchButton: true,
		v8_attributionText: true,
		v8_automaticHeadings: true,
		v8_unsetRemovesKey: true,
	},
}
```

`v8_ariaControlTooltip` switches leftover hint.css control tooltips (RegionSelector) to the ARIA `Tooltip`.
Omitted or `false` keeps `ms3-hint--*` classes.

`v8_stackedFilters` places filters above the list in the mobile view. The visual and keyboard order match.
Omitting the flag keeps the 7.x side-by-side layout, unless you fill the slots `SidebarLeft` or `SidebarRight`: these
columns stand above and below the list there. Rebuild the UI styles when opting in.

`v8_listSearchButton` expands list text search from a labeled button. Omitted or `false` keeps the visible
label + input so 7.x host CSS does not break. This will be the only list-search chrome in v8.

`v8_attributionText` renders a layer's `metaData.attribution` as plain text (no HTML parsing, entities such as
`&amp;` are not decoded). Omitted or `false` renders it as HTML. Markup goes in
`metaData.dangerouslySetAttributionHtml`, which is always rendered as HTML (also without the flag) and takes
precedence when a layer sets both; `attribution` then stays the plain-text form for consumers that render text.
An empty string in either field counts as not set.
Config helper: `metaDataWithAttributionHtml(metaData, html)`.

Migration: move HTML attributions from `attribution` to `dangerouslySetAttributionHtml`, then enable
`v8_attributionText`. Plain-text attributions need no change.

`v8_nativeTimeFilter` uses browser date inputs. Submitting a range includes the full final UTC day
(`23:59:59.999Z`). Omitted or `false` keeps Flatpickr and the midnight end bound. Both variants read
existing ISO dates. The flag only changes dates submitted by the form. With the flag, the page does not load
Flatpickr at all; otherwise it loads when the time filter is shown.

`v8_unsetRemovesKey` makes the `unset(path)` action delete the key from the Redux state when its parent is a plain
object, instead of leaving it there with an `undefined` value. Array elements are still set to `undefined`, and a
plain `set(path, undefined)` is unchanged. Omitted or `false` keeps today's behavior. The flag applies to the store
of this instance only. To drop a layer or feature source, prefer `removeLayer` / `removeFeatureSource`, which work
without the flag. This will be the only `unset` behavior in v8. A host that creates the `@mapsight/core` store itself
passes `future: {v15_unsetRemovesKey: true}` in the options argument of `createMapsightStore`.

Complete snapshots from `nodeEmbed` record keys deleted from the server's initial state. Hydration applies these
deletions to the merged config before creating the client store and the React hydration snapshot. Unmarked
`reHydratedState` payloads are partial overlays, so omitted keys can still come from the client base config.

New UI is not hidden behind flags; only leftover behavior that must stay dual-path in this major.

### HTML in config

The chrome renders these config and feature fields as HTML (`dangerouslySetInnerHTML`). They must only contain
trusted content; escape or sanitize text you do not control before it reaches them.

- `map.layers.*.metaData.attribution`: HTML unless `future.v8_attributionText` is enabled.
- `map.layers.*.metaData.dangerouslySetAttributionHtml`: always HTML.
- `map.layers.*.metaData.legend`: legend overlay.
- `map.layers.*.metaData.miniLegend` when it is a string: mini legend.
- Feature property `description`: feature details, when no details URL is set.
- Feature property `listInformation`: extra HTML in list rows.
- Feature property `tooltip`: map tooltip.
- Feature property `overrideListHtml` (deprecated, also via `__overrideListHtmlProp`): whole list row.
- The HTML document that a feature's `detailsUrl` returns: feature details body. A server render only loads it from
  [origins that you allow](#createoptionsdetailsurlorigins).
- The translation string `ui.map.usage.html`: keyboard usage text for the map (visually hidden).

### `createOptions.headings`

With `future.v8_automaticHeadings: true`, choose the first native heading rank inside the instance:

```ts
createOptions: {
	future: {v8_automaticHeadings: true},
	headings: {
		baseLevel: 2,
		overrides: {timeFilter: "div"},
	},
}
```

`baseLevel` accepts integers 1–6 and defaults to 2 in automatic mode. Use 3 inside a host `h2` section.
Overrides accept `h1`–`h6`, `div`, or `p` by semantic slot. Explicit component element props take precedence.
Without the flag, the heading options are inactive and historical elements remain.

For feature lists, change a fixed `uiState.list.renderGroupAs: "h3"` to `"auto"` to adopt contextual headings;
falsy values still disable grouping. `<Instance>` and default renderers share the same context. Supply identical
options during SSR and hydration. See the [heading guide](../../packages/ui/docs/HEADINGS.md) for slots, composition,
dialogs, limits, and migration.

### `createOptions.detailsUrlOrigins`

Only for hosts that render on the server. The server loads the document behind a feature's `detailsUrl` only from the
origin of `createOptions.baseUrl` and from the origins in this list. The browser loads the others after hydration.

```ts
createOptions: {
	baseUrl: "https://www.example.org",
	detailsUrlOrigins: ["https://data.example.org"],
}
```

Default `[]`. `dangerouslyAllowAnyDetailsUrlOrigin: true` allows every origin. Use it only if you control the data of all
feature sources. See [What a server render loads](SSR_HYDRATION.md#what-a-server-render-loads) for the other limits.

### `createOptions.components`

Your own React components for the slots of the built-in app, such as `AppHeader`, `SidebarLeft` or
`MapOverlayTopRight`. See [Extend the built-in app](EXTEND_THE_APP.md).

### `createOptions.uiState.skipLinks`

Opt in to skip links at the start of the instance: "Zur Karte springen", "Zur Liste springen" and "Zur Suche springen"
(English: "Skip to the map / list / search"). Each appears only when its target is present and visible: a
keyboard-operable map, the feature list, the search input. They are hidden until they receive keyboard focus and are
the instance's first tab stops. Screen reader users also have the map and list landmarks; sighted keyboard users have
no browser shortcut for landmarks, so skip links are the way past the map controls.

```ts
createOptions: {
	uiState: {skipLinks: true},
}
```

Default `false`, so existing embeds keep their markup and tab order. The links render after hydration, so the server
markup is the same either way. Leave them off if the host page already provides equivalent skip links into the
instance. The default is planned to become `true` in v8.

---

## Validation (Zod)

| Export                     | Import from                           |
| -------------------------- | ------------------------------------- |
| `mapsightConfigSchema`     | `@mapsight/ui/config/schema/index`    |
| `mapsightConfigSchemas`    | `@mapsight/ui/config/schema/index`    |
| `validateMapsightConfig()` | `@mapsight/ui/config/schema/validate` |

`mapsightConfigSchemas` holds one schema for each slice.

In development, invalid config logs a Zod warning; production behaviour is host-defined.

Messages list one `path: message` entry per issue, separated by `;`. For union fields the message describes the most relevant branch instead of a generic "Invalid input", for example `map.layers.base.options.source: "options.source" is reserved for a source description ({type, options}). Name the style source of a MapboxVectorLayer with "options.sourceId" instead.` or `map.layers.base.options.source.type: Invalid input: expected string, received undefined`. Validation outcomes are unchanged; only the messages are more specific.

Development builds also warn about probable mistakes that the schema accepts, because the same config could be right for a
host with its own controllers or OpenLayers types:

- misspelled keys, for example `featureSource` instead of `featureSources`
- a layer, a combined source or a list that refers to a feature source that does not exist
- a remote source without a URL, and values of the wrong type in `map.view`, `featureSelections` and the options of known
  sources
- `pauseWhenHidden` for a source that does not refresh, and a `staleAfter` that is not longer than `timer` or belongs to a
  combined source
- options that a layer, source, view or interaction does not support, and unknown types
- a map center in degrees instead of metres

---

## Examples

| Example                | Location                                                        |
| ---------------------- | --------------------------------------------------------------- |
| Rich demo config       | `apps/demos/src/ui-demos/full-config.tsx`                       |
| Minimal test fixtures  | `packages/ui/src/js/config/__tests__/mapsight-config.test.ts`   |
| Host embed inline JSON | `starters/mapsight-host-starter` → `dist/snippets/` after build |

---

## Related

- [Getting started](../getting-started.md)
- [Publishing data](PUBLISHING_DATA.md)
- [CMS embed pattern](CMS_PHP.md)
- [SSR hydration](SSR_HYDRATION.md)
