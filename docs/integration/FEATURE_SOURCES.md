# Feature source cache and HTTP validators

`@mapsight/core` can optionally cache **xhr-json** feature documents (typically GeoJSON
over HTTP) and revalidate them with conditional requests. The cache is **opt-in**:
without an injected adapter, loads use today’s direct fetch path.

This note covers the client contract and the host/proxy headers that make 304
responses useful for scheduled GeoJSON publishers (including mapsight-pulp
outputs). For pulp deployment shape, see [PULP.md](PULP.md). For data that changes while the page is open, see
[Live data](#live-data).

---

## Feature ids

Feature ids must be unique across all feature sources of one Mapsight instance and should be strings. Feature
selections store only ids (`packages/core/src/js/lib/feature-selections/selectors.ts`), and
`findFeatureSourceIdForFeatureId` resolves an id to the first source that lists it (a `combined` source only if no
other source does). When datasets number features independently, prefix the ids per source in the data pipeline. See
[Publishing data](PUBLISHING_DATA.md).

---

## Live data

A source with `doRefresh` and `timer` (milliseconds) fetches its URL again in that interval:

```ts
import {xhrJsonRefreshing} from "@mapsight/ui/config/feature/sources";

const featureSources = {
	bikeDocks: xhrJsonRefreshing("/data/bike-docks.geojson", 60_000, {
		pauseWhenHidden: true,
		staleAfter: 240_000,
	}),
};
```

In JSON, this is `{"type": "xhr-json", "url": "…", "doRefresh": true, "timer": 60000, "pauseWhenHidden": true, "staleAfter": 240000}`.

### Pause in hidden pages (`pauseWhenHidden`)

By default, a source keeps refreshing while nobody can see the page, for example in a background tab. With
`pauseWhenHidden: true` it rests until the page is visible again. If a refresh is due by then, it starts at once. A
request that is already running finishes.

This is a setting of the source, because it depends on the data and its use: leave it out if hidden pages also need the
data, for example for a sound or a counter in the page title. A dashboard on a wall screen is visible all the time, so
it keeps refreshing with either setting.

`suspendRefresh()` works independently of this. A source refreshes only if the host has not suspended the refreshing
_and_ the page is visible.

React Native has no `document`, so a page there is never hidden. Dispatch `suspendRefresh()` and `resumeRefresh()` when
the `AppState` changes.

### Longer waits after errors

When a refresh fails, the next one comes later, so that a server in trouble gets less work:

- Each failure in a row doubles the wait, up to eight times the interval but at most five minutes (or one interval, if
  that is longer). With an interval of one minute: 2, 4, 5, 5 … minutes, counted from the failure.
- Up to 20 percent (at most 30 seconds) are added at random, so that the visitors do not all return in the same second.
- If a response with status 429 or 503 has a `Retry-After` header, the source waits at least that long, up to a day. For
  URLs on another origin, that server has to send `Access-Control-Expose-Headers: Retry-After`.
- A failure also counts while the [document cache](#opt-in-via-createoptions--store-extra-argument) still provides data.
- The first success brings back the normal interval. So does a new URL.
- While the browser reports that it is offline, the interval stays the same, so the data returns soon after the
  connection.

This applies to all `xhr-json` sources and needs no setting. `load(controllerName, id, {forceRefresh: true})`, which the
"Try again" button of the list also uses, asks the server right away.

### Show the age of the data (`staleAfter`)

`staleAfter` is the time in milliseconds after which loaded data may be out of date. If a visible layer uses a source
with this setting, the map shows a small line:

- "Data loaded: 14:05", in the language of the page and the time zone of the visitor. If that was not today, the line
  adds the date.
- "Data may be out of date" above it, once the last successful load is older than `staleAfter`.

The line gives the time of **loading**. Mapsight does not know when the data was measured or edited. If your data
contains such a time, show it in the feature details or the list. A response from an HTTP cache also counts as loaded
now, so send `Cache-Control: no-cache` for live data.

Choose at least four times `timer`. Then one failed refresh, after which the source waits longer, does not lead to the
note yet. If several visible sources have the setting, the line shows the oldest of their times, and the note appears as
soon as the data of one source is too old. For a `combined` source, set it on the sources that it combines. Data that is
not on the map does not count: that of a source that has never been loaded, or of a failed one that the combined source
leaves out. The list and `onSourceStatus` report their errors.

Screen readers do not announce every refresh. They announce once that the data may be out of date, and once that it is
fresh again.

| To …                            | Use                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| change the texts                | `ui.map-overlay.data-age.loaded` (with `{time}`) and `ui.map-overlay.data-age.stale`                        |
| replace or remove the line      | `createOptions.components: {MapOverlayDataAge: …}`                                                          |
| show it in your own map overlay | `<MapOverlayDataAge />` from `@mapsight/ui/components/map-overlay/data-age` (default export)                |
| build your own display          | [`useDataAge()`](CUSTOM_INTERFACE.md), or `dataAgeSelector` from `@mapsight/ui-headless/selectors/data-age` |

If a host fills the component slot `MapOverlayBottomLeft`, this line is gone, unless the component renders `fallback`.

### Vector tiles

A `VectorTileSource` of a layer takes `timer` and `doRefresh` in its options. It requests the visible tiles again in that
interval. It needs no `pauseWhenHidden`: a map that is not drawn, because the page or the layer is hidden, requests no
tiles. If all tiles fail, the waits grow as above, but browsers do not tell Mapsight about `Retry-After` for tiles.
`suspendRefresh()` has no effect on tiles.

OpenLayers removes the shown tiles when it reloads them. Such a layer can flicker, or stay empty while its server is
down. If your own code uses one source object for several layers, hide and show them together, because OpenLayers can
otherwise keep the old tiles.

---

## Opt-in via `createOptions` / store extra argument

Pass a `FeatureSourceCache` implementation through UI `createOptions` (forwarded
into the Redux store extra argument):

```ts
import type {CreateOptions} from "@mapsight/ui/types";

import {createMemoryFeatureSourceCache} from "@mapsight/core/lib/feature-sources/cache";

const featureSourceCache = createMemoryFeatureSourceCache();

// Pass these options to `browserEmbed()`, `create()` or `<Instance>`.
const createOptions: CreateOptions = {
	featureSourceCache,
	/** Optional revision token included in document cache keys. */
	featureSourceRevision: appVersion,
	/** Optional clamp for persist / freshness (ms). */
	featureSourceCacheTtl: {
		minMs: 10_000,
		defaultMs: 5 * 60 * 1000,
		maxMs: 60 * 60 * 1000,
	},
};
```

| Option                      | Role                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `featureSourceCache`        | Adapter (`get` / `put` / `delete` / byte estimate / LRU). Memory today; IndexedDB later in the browser.                                                                                                     |
| `featureSourceRevision`     | Shared revision (`appVersion` / publish id) folded into document keys so a deploy invalidates old bodies.                                                                                                   |
| `featureSourceCacheTtl`     | Clamp: skip persist when origin lifetime is shorter than `minMs`; default freshness when `max-age` / `Expires` are absent; never treat stored docs as fresh longer than `maxMs`. Defaults: 10s / 5min / 1h. |
| `sharedCache` (store extra) | Shared-cache freshness (`s-maxage`, `proxy-revalidate`). Defaults to `true` when `window` is undefined (SSR sidecar).                                                                                       |

Helpers live under `@mapsight/core/lib/feature-sources/cache`:

- `createMemoryFeatureSourceCache()` — process / tab memory adapter
- `warmFeatureSourceUrl(cache, url, revision?)` — prefetch through the same flight slot as `load()`
- `purgeDocumentCacheEntries(cache, urls?)` — drop stored documents (omit `urls` to clear all). Used by SSR publish hooks so the next render cannot dehydrate a pre-publish body.

Missing `featureSourceCache` means no document cache and no `If-None-Match` from a prior entry.

---

## Conditional fetch (`If-None-Match` / `ETag`)

`fetchXhrJson` in `@mapsight/core` sends conditional headers when a cached entry
has validators **and** the request is same-origin (or non-browser):

- `If-None-Match` ← stored `ETag`
- `If-Modified-Since` ← stored `Last-Modified` (supported if the host sends it; see host contract below)

On **304 Not Modified**, the loader skips `JSON.parse` and reuses the cached body
(updating freshness metadata). A 304 without having sent a conditional header is
treated as an error.

Cross-origin browser fetches do not attach conditional headers (CORS
`Access-Control-Expose-Headers` / credential constraints); prefer same-origin
GeoJSON URLs for polling.

---

## Host contract for features-stable 304s

Mapsight’s document cache is only as good as the **origin ETag**. For scheduled
rewrites that bump metadata inside the GeoJSON (for example a build timestamp)
while **features** are unchanged:

1. **Hash features only** for the validator — not the whole file and not
   metadata-only fields that change every rewrite.
2. Serve a **weak ETag** such as `W/"<hex>"` derived from that features digest
   (a sidecar file the web server can map onto `ETag` without parsing JSON is
   fine).
3. Send **`Cache-Control: no-cache`** (or `must-revalidate`) so clients
   revalidate on each poll and can receive 304 when features are unchanged.
   `no-cache` is stored and revalidated by the Mapsight cache; it is not
   `no-store`.
4. **Proxies must forward** `If-None-Match` and `ETag` end-to-end.
5. **Do not rely on `Last-Modified` / file mtime** to fake freshness — rewriting
   the file updates mtime even when features are identical. Prefer the
   features-stable ETag; Mapsight may still send `If-Modified-Since` if a
   `Last-Modified` was previously stored, but hosts should not depend on it for
   this case.

Disable automatic strong file ETags based on inode/mtime/size for these URLs so
they do not fight the features-stable weak ETag.

A **200** response still requires parsing the body. Unchanged features with a
correct features-stable ETag should 304 instead.

---

## Freshness clamp and purge

- Responses with `no-store` (or `private` on a shared cache) are not persisted.
- Origin lifetimes shorter than `featureSourceCacheTtl.minMs` are not persisted.
- `purgeDocumentCacheEntries` bumps a write generation so in-flight warms cannot
  put a stale body back after purge.

---

## Related

- [PULP.md](PULP.md) — scheduled GeoJSON writers
- [CONFIG_REFERENCE.md](CONFIG_REFERENCE.md) — `featureSources` in embed config
- [SSR_HYDRATION.md](SSR_HYDRATION.md) — dehydrated state and sidecar warm/purge
- [Feature-source V8 heap calibration and eviction design notes](../development/FEATURE_SOURCE_EVICTION_AND_HEAP.md) — retained heap estimation and browser L0/L1 eviction findings
- [`@mapsight/core` Redux architecture](../../packages/core/docs/REDUX_ARCHITECTURE.md)

For request ownership, URL/type invalidation, edits during loading, and refresh
timer behavior, see [Feature-source load ownership](FEATURE_SOURCE_LOAD_LIFECYCLE.md).
