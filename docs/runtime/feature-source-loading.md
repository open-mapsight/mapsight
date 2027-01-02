# Feature-Source Loading

Mapsight follows a **GeoJSON-first** feature architecture
([Decision 003](../architecture/decisions/003-geojson-first-data-model.md)): interactive features live in the Redux
`featureSources` slice as GeoJSON `FeatureCollection` objects so maps, lists, filters, search, and SSR share one
serializable source of truth. Vector tiles, WMS/WMTS rasters, and optional direct WFS layers live alongside them in
`map.layers`.

---

## Feature source types (`FeatureSourcesController`)

Every entry under `featureSources.<id>` is validated by `featureSourceConfigSchema`
(`packages/core/src/js/lib/feature-sources/schema.ts`) and uses one of four `type` values:

| `type`       | Config builder (`@mapsight/ui/config/feature/sources`)    | How data enters the store                                                                                       |
| ------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `"xhr-json"` | `xhrJson(url)` / `xhrJsonRefreshing(url, timer, options)` | Fetches a GeoJSON `FeatureCollection` over HTTP via `fetch()` (`fetchXhrJson` in `xhr-json-loader.ts`)          |
| `"noop"`     | `plain(data?)`                                            | Host or plugin pushes data via `setData(controllerName, id, fc)` or starts with inline `data`                   |
| `"local"`    | _(configured directly or via `bindFeatureSourceToStore`)_ | Reads and transforms another Redux slice via `selector` + `transformer` (`local-state-loader.ts`)               |
| `"combined"` | `combinedFeatureSource(featureSourceNames)`               | Aggregates features from member sources in `featureSourceNames` (`combined-loader.ts` + controller observation) |

### Connecting a feature source to a map layer

Map layers reference a feature source by ID using `VectorFeatureSource`:

```ts
import {
	TAG_FILTER,
	withFilter,
	xhrJsonRefreshing,
} from "@mapsight/ui/config/feature/sources";
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

const config = {
	featureSources: {
		places: withFilter(
			xhrJsonRefreshing("/data/places.geojson", 60_000, {
				pauseWhenHidden: true,
				staleAfter: 300_000,
			}),
			TAG_FILTER,
		),
	},
	map: {
		layers: {
			places: interactiveFeatures("places", true, {}, "features", {
				clusterFeatures: true,
				clusterFeaturesOptions: {distance: 40},
			}),
		},
	},
};
```

Under the hood:

1. `VectorFeatureSource` connects via `FeatureSourceConnector` to a deduplicated `SharedReadonlyVectorFeatureSource`
   cache scoped per `(store, controllerName, id, targetControllerName, externalProjection, internalProjection, format)`.
2. When the layer becomes visible and OpenLayers calls `loadFeatures`, `VectorFeatureSource._loader` triggers
   `dispatch(load(controllerName, id))`.
3. `SharedReadonlyVectorFeatureSource` computes a fingerprint (`featureCollectionFeaturesKey`) so identical poll
   responses skip GeoJSON re-parsing, and uses `updateFeaturesInSource` to diff existing OpenLayers features by ID in
   place.
4. When a GeoJSON collection contains malformed geometries, `_readFeatures()` falls back to feature-by-feature parsing,
   keeps valid features visible, and logs a deduplicated warning naming up to five failing feature IDs.

---

## WFS and OGC API Features

Mapsight intentionally does **not** run a heavy client-side WFS query engine inside `FeatureSourcesController`. Instead,
choose the pattern matching your dataset size and backend:

### 1. OGC API Features (GeoJSON `items` endpoint)

OGC API Features endpoints (`/collections/{collectionId}/items?f=json`) return standard RFC 7946 GeoJSON
`FeatureCollection` payloads (with `EPSG:4326` `[lon, lat]` coordinates), so they plug directly into an `xhr-json`
feature source:

```ts
import {xhrJson} from "@mapsight/ui/config/feature/sources";

const featureSources = {
	charging: xhrJson(
		"https://geo.example.org/ogcapi/collections/charging/items?f=json&limit=1000",
	),
};
```

Watch out for:

- **Pagination:** `xhr-json` performs a single GET request and does **not** automatically follow `links[rel="next"]`.
  Ensure `limit` covers the collection or pre-aggregate server-side.
- **CORS:** Cross-origin endpoints need `Access-Control-Allow-Origin` headers, or must be reverse-proxied on the host
  origin.

### 2. WFS → GeoJSON (recommended for communicative maps)

- Request GeoJSON output from GeoServer/WFS (`outputFormat=application/json&srsName=EPSG:4326`) into an `xhr-json`
  source, or schedule a static GeoJSON export (for example via `mapsight-pulp`) for predictable caching and zero WFS
  load spikes. See [OGC overlay layers](../integration/OGC_LAYERS.md) and
  [Publishing data](../integration/PUBLISHING_DATA.md).

### 3. Direct OpenLayers `WFSFormat` + `VectorSource` (opt-in)

If a map layer must consume GML/WFS directly without going through `featureSources`:

1. Inject `WFSFormat` (`@mapsight/core/ol-proxy/definitions/format/WFSFormat`) via
   `createOlProxyPlugin({ dependencies: [WFSFormat] })`.
2. Configure a `VectorLayer` whose `source` has `type: "VectorSource"`, `format: { type: "WFSFormat" }`, and a `url`
   or `loader` function.

Note that direct `VectorSource` layers bypass Redux `featureSources`, lists, filters, and SSR dehydration.

---

## Vector tiles

Mapsight supports vector tiles through two `ol-proxy` paths (both require injecting their definitions via
`createOlProxyPlugin({ dependencies: [...] })`):

### 1. OpenLayers `VectorTileLayer` + `VectorTileSource` + `MVTFormat`

- Definitions:
    - `@mapsight/core/ol-proxy/definitions/layer/VectorTileLayer`
    - `@mapsight/core/ol-proxy/definitions/source/VectorTileSource`
    - `@mapsight/core/ol-proxy/definitions/format/MVTFormat`
- Mapsight's `VectorTileSource` (`packages/core/src/js/lib/map/lib/VectorTileSource.ts`) extends `ol/source/VectorTile`
  with optional periodic tile refresh (`doRefresh: true`, `timer: <ms>`).
- Refresh timers only run while a layer actively draws tiles; hidden tabs, hidden layers, or unmounted maps pause
  fetching automatically, and consecutive tile load failures back off using `getRetryDelay()` (and pause while
  `isDeviceOffline()`).

### 2. Mapbox / MapLibre style vector basemaps (`MapboxVectorLayer` / `LazyMapboxVectorLayer`)

- Definitions:
    - `@mapsight/core/ol-proxy/definitions/layer/MapboxVectorLayer`
    - `@mapsight/core/ol-proxy/definitions/layer/LazyMapboxVectorLayer` (lazy-loads `ol-mapbox-style` on demand)
- Use these for vector tile basemaps described by a Mapbox/MapLibre style JSON document rather than individual MVT
  layers.

---

## Clustering

`VectorFeatureSource` includes built-in clustering managed by `FeatureClusterManager`
(`packages/core/src/js/lib/map/lib/VectorFeatureSource/FeatureClusterManager.ts`), using `@mapsight/lib-ol/feature/cluster`.

Enable clustering directly on `VectorFeatureSource` options (no extra `ClusterSource` wrapper required):

```ts
const sourceOptions = {
	clusterFeatures: true,
	clusterFeaturesOptions: {
		distance: 45, // pixel radius for grouping features
		spread: true, // spread coincident points in a radius near min resolution
		spreadDistance: 20,
		spreadRadius: 24,
		spreadFeaturesIfCloseToMinResolution: true,
		showExpansion: true, // replace cluster with members and highlight expansion hull on select
		fitInViewSelections: ["select"],
		fitInViewOptions: {
			duration: 300,
			padding: [60, 100, 60, 100],
			maxZoom: 17,
			keepZoom: false,
			skipIfInView: false,
		},
	},
};
```

Key behaviors in `FeatureClusterManager`:

- **Resolution-aware recomputation:** `VectorFeatureSource.loadFeatures()` forwards the current map resolution to
  `FeatureClusterManager.setResolution(resolution)` and refreshes whenever cluster groupings change.
- **Cluster expansion (`showExpansion: true`):** Selecting a cluster replaces it immediately with its member features
  while fitting the view, rendering a temporary convex-hull area feature carrying style properties
  `clusterExpansionArea` and `clusterExpansionOpacity` (`1` → `0`). Under `prefers-reduced-motion` or visible keyboard
  focus, the hull stays visible until the user zooms or changes selection.
- **Custom cluster properties:** Override cluster feature properties per map via
  `MapController` (`WithClusterFeatureFunction`) instead of the default
  `defaultClusterFeaturePropertiesFunction`.
- **Raw OpenLayers `ClusterSource`:** `@mapsight/core/ol-proxy/definitions/source/ClusterSource` is also available if
  you build a custom `VectorSource` pipeline outside `FeatureSourcesController`.

---

## HTTP caching, revalidation, and periodic refresh

### Document cache (`FeatureSourceCache`)

Pass a cache via `createMapsightStore(..., { extraArgument: { featureSourceCache, featureSourceRevision, sharedCache,
featureSourceCacheTtl } })` (or `@mapsight/ui` `createOptions`):

- `createMemoryFeatureSourceCache()` (`@mapsight/core/lib/feature-sources/cache`) provides an in-memory LRU cache.
- **RFC 9111 / RFC 5861 freshness:** Evaluates `Cache-Control` (`max-age`, `s-maxage` when `sharedCache` is true,
  `no-cache`, `no-store`, `stale-while-revalidate`, `stale-if-error`), `Expires`, `Age`, and `Date` headers, clamped by
  `featureSourceCacheTtl` (defaults: 10s min, 5m default, 1h max).
- **Conditional requests (`ETag` / `Last-Modified`):** `fetchXhrJson` sends `If-None-Match` and `If-Modified-Since` to
  accept `304 Not Modified` responses. In browsers, conditional headers are sent **only for same-origin URLs**
  (`maySendConditionalHeaders`) so cross-origin GeoJSON hosts do not trigger extra CORS preflights.
- **Single-flight deduplication:** Concurrent loads of the same cacheable URL share one upstream request
  (`singleFlightIfShareable`).
- **Cache control on `load()`:** Pass `useCache`:
    - `USE_CACHE_YES` (`true`, default): read cache, revalidate or fetch as needed.
    - `USE_CACHE_NO` (`false`): bypass cached read.
    - `USE_CACHE_ONLY` (`"only"`): serve only from cache; fails with `ERROR_COLD_CACHE` (`"errorColdCache"`) on miss.
- **Purging:** Call `purgeDocumentCacheEntries(cache, urls?)` to evict specific URLs or all cached documents and bump
  write generations so in-flight fetches cannot repopulate stale entries.

### Polling, visibility pause, and exponential backoff

When a source sets `doRefresh: true` and `timer: <ms>`:

1. `createRefreshScheduleMiddleware()` tracks active schedules per store using a `WeakMap` (so disposed stores are
   garbage-collected cleanly).
2. `pauseWhenHidden: true` listens to `document` `visibilitychange` only while needed, pausing polls in background tabs
   and firing any overdue refresh immediately when the tab becomes visible again.
3. `suspendRefresh()` / `resumeRefresh()` pause or resume all schedules in a store (automatically suspended on server
   renders). `pauseRefreshUntilNextLoad(controllerName, id)` pauses one source until the next explicit load.
4. **Failure backoff (`getRetryDelay`):** Consecutive failures double the wait up to 3 doublings (`8×`), capped at 5
   minutes (`MAX_BACKOFF_MS`), honoring `Retry-After` headers on HTTP `429` and `503` (seconds or HTTP-date, capped at
   24 hours), plus up to 20% random jitter (max 30s) to prevent thundering herds.
5. `staleAfter: <ms>` lets the UI display when the data was last loaded (`loadedAt`) once it exceeds the freshness
   threshold.

---

## Load states, errors, and awaiting completion

### Observing load state

Use `getFeatureSourceLoadState(source)` (`@mapsight/core/lib/feature-sources/load-state`) or the React hook
`useFeatureSourceLoadState(id, controllerName?)` (`@mapsight/ui/hooks/useFeatureSourceLoadState`):

| State       | Meaning                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------- |
| `"missing"` | No entry exists for `id` in the controller slice                                                  |
| `"loading"` | `source.isLoading === true` (takes precedence over a previous `error` while a retry is in flight) |
| `"error"`   | `source.error != null` and no request is currently in flight                                      |
| `"ok"`      | `source.data != null` (including an empty `{ type: "FeatureCollection", features: [] }`)          |
| `"idle"`    | Configured, but no data, no error, and no load started yet                                        |

Legacy status selector `getFeatureSourceStatus(source)` (`@mapsight/core/lib/feature-sources/selectors`) maps to
`STATUS_ERROR` (`"error"`), `STATUS_LOADING` (`"loading"`), or `STATUS_OK` (`"ok"`).

### Error handling and retrying

- **Errors block automatic immediate retries:** `dispatch(load(controllerName, id))` is a no-op if `isLoading` is true
  or if `hasFeatureSourceLoadError(source)` is true, unless you pass `{ forceRefresh: true }`.
- **Network / HTTP / payload errors:** `fetchXhrJson` throws `XhrJsonHttpError` (with `.status` and optional
  `.retryAfterMs`) on non-2xx responses and `XhrJsonPayloadError` if the JSON body is not an object or `features` is not
  an array.
- **`noop` (`plain()`) without initial data:** If a visible layer or list triggers `load()` on a `plain()` source that
  has no `data`, `noop-loader` rejects with `NO_DATA` (`"no data"`). Pass `plain({ type: "FeatureCollection", features:
[] })` if the source is expected to start empty before the host pushes features via `setData()`.
- **Local edits survive failed reloads:** `hasFeatureSourceLocalEdits(source)` stays true during a reload and failed
  reloads keep previously loaded/edited data intact.

### Waiting for sources to settle (`whenFeatureSourcesSettled`)

Because `dispatch(load(...))` queues work and never rejects on HTTP errors, observe completion with
`whenFeatureSourcesSettled(store, controllerName, ids, options)`
(`@mapsight/core/lib/feature-sources/when-settled`):

```ts
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {whenFeatureSourcesSettled} from "@mapsight/core/lib/feature-sources/when-settled";

// Initial load (e.g. in SSR beforeRender or a test):
store.dispatch(load("featureSources", "places"));
const result = await whenFeatureSourcesSettled(
	store,
	"featureSources",
	["places"],
	{timeoutMs: 10_000},
);
// result: { status: "settled" | "timeout" | "aborted", sources: { places: "ok" | "error" | "missing" } }

// Forcing a refresh on a source that already has data:
const wait = whenFeatureSourcesSettled(store, "featureSources", ["places"], {
	after: "next-completion",
	signal: controller.signal,
});
store.dispatch(load("featureSources", "places", {forceRefresh: true}));
const refreshed = await wait;
```

Note that `combined` sources settle as `"ok"` as soon as the controller performs its initial aggregation pass, even if
member sources are still loading — always pass the **member source IDs** to `whenFeatureSourcesSettled`.
