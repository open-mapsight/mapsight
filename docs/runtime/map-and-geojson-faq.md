# Map and GeoJSON FAQ

Practical answers to common runtime, projection, GeoJSON, styling, and SSR issues — grounded directly in Mapsight's
implementation.

---

## Map & View

### Why is my map blank or centered in the ocean near `[0, 0]`?

Most often, `map.view.center` was passed as WGS 84 degrees `[lon, lat]` (for example `[10.0, 51.0]`) while OpenLayers
interprets the view in **`EPSG:3857` meters**. Every degree coordinate on Earth lies within 180 meters of `[0, 0]` in
the Gulf of Guinea.

- Convert degrees with `fromLonLat([lon, lat])` from `ol/proj` (or `lonLatToWebMercator(lon, lat)` from
  `@mapsight/ui/helpers/geo`), **or** call `useGeographic()` from `ol/proj` before creating the map.
- In development mode at `zoom >= 5`, `WithMap` logs a warning from `warnIfCenterIsInDegrees` showing the converted
  meter values.

### Why did setting `map.view.projection` not switch my map to `EPSG:25832`?

`packages/core/src/js/ol-proxy/definitions/View.ts` does not pass `projection` to `ol/View`; Mapsight always creates
the OpenLayers `View` in `EPSG:3857`.

To use data in `EPSG:25832` (or another regional CRS):

1. Register the CRS in the top-level `projections` config slice (`["EPSG:25832", "+proj=utm +zone=32 ..."]`) so
   `ProjectionsController` registers it with `proj4` and OpenLayers.
2. Set `projection: "EPSG:25832"` on the **source** (`TileWMSSource`, `WMTSSource`, or `VectorFeatureSource`).
   OpenLayers reprojects the source into the `EPSG:3857` view automatically.

See [Projections and coordinates](projections-and-coordinates.md).

### Why is `viewResolutionSelector` still in meters after I called `useGeographic()`?

By design (`packages/core/src/js/lib/map/selectors.ts`), `viewCenterSelector` and `viewExtentSelector` convert to the
active `getUserProjection()`, while `viewResolutionSelector` **always** reports `EPSG:3857` meters per pixel (matching
OpenLayers' internal view resolution).

### Why does `ol-proxy` log `Dependency unknown/not injected` for `XYZSource`, `WMTSSource`, `VectorTileLayer`, or `WFSFormat`?

`createOlProxyPlugin()` (`packages/ui/src/js/plugins/common/ol-proxy.ts`) injects only the common default layer, source,
format, and interaction definitions to keep the default bundle small.

Import the extra definition from `@mapsight/core/ol-proxy/definitions/...` and pass it to
`createOlProxyPlugin({ dependencies: [XYZSource, WMTSSource, VectorTileLayer, VectorTileSource, MVTFormat] })` (or call
`di.injectDefinitions([...])` before store initialization).

---

## GeoJSON & Feature Sources

### Why are my GeoJSON features in the wrong place or missing entirely?

Check these four causes in order:

1. **Swapped `[lat, lon]` coordinates:** RFC 7946 GeoJSON requires `[longitude, latitude]`.
2. **Projected GeoJSON without a declared CRS:** If coordinates are in UTM or Gauss-Krüger meters rather than degrees,
   register the EPSG code in `projections` and either set `projection: "EPSG:..."` on `VectorFeatureSource` options or
   include a named `crs` on the `FeatureCollection`. Otherwise `SharedReadonlyVectorFeatureSource` assumes `EPSG:4326`.
3. **Unregistered `proj4` code:** Check console warnings for `mapsight: no definition for the projection "…"`.
4. **Malformed geometry:** `SharedReadonlyVectorFeatureSource._readFeatures()` skips unreadable features individually so
   valid ones still render, and logs `[mapsight] <controller>.<id>: left out N of M features… Check their geometry`.

### Why do features disappear, duplicate, or lose selection when a source refreshes?

`updateFeaturesInSource` (`packages/core/src/js/lib/map/lib/VectorFeatureSource/updateFeaturesInSource.ts`) reconciles
existing OpenLayers features against incoming GeoJSON by **feature ID** (`getOlFeatureId`). Existing features without an
ID are removed on update, and changing IDs forces remove + add (dropping selection identity).

Always give every GeoJSON feature a **stable top-level `id`** (`{ type: "Feature", id: "station-42", geometry: ...,
properties: ... }`), not only inside `properties.id`.

### Why did changing a GeoJSON feature property not update the map symbol?

Two runtime optimizations can hide a property change:

1. **Allowed style property filtering (`allowedProps` / `corePropertyKeys`):** `WithStyleFunction` tells
   `VectorFeatureSource` which property keys the compiled stylesheet actually inspects
   (`corePropertyKeysFromAllowedProps(styleFunction.allowedProps)`). When `updateFeaturesInSource` updates an existing
   feature in place, it copies only `geometry` and keys in `coreKeys` (`DEFAULT_CORE_PROPERTY_KEYS` plus compiled style
   keys). If your custom runtime style function reads a property dynamically without declaring `allowedProps`, set
   `styleFunction.allowedProps = false` (or list the key in `allowedProps`).
2. **In-place mutation or unchanged fingerprint:** `SharedReadonlyVectorFeatureSource` skips re-applying data when
   `data.features` is the same array reference or `featureCollectionFeaturesKey(data)` matches the previous render. Always
   dispatch Mapsight feature-source actions (`setData`, `updateFeature`, `updateFeatureProperty`) with new object/array
   references rather than mutating Redux state in place.

### Why does a `plain()` (`noop`) feature source enter error state `"no data"`?

`noop-loader.ts` rejects with `NO_DATA` (`"no data"`) when a visible layer or list triggers `load()` on a `noop` source
whose `data` is unset. Pass an empty `FeatureCollection` at configuration time if the host fills the source later:

```ts
import {plain} from "@mapsight/ui/config/feature/sources";

const featureSources = {
	hostPins: plain({type: "FeatureCollection", features: []}),
};
```

### Why did `dispatch(load("featureSources", id))` do nothing after a network error?

By design (`packages/core/src/js/lib/feature-sources/actions.ts`), `load()` ignores calls when `isLoading` is true or
when `hasFeatureSourceLoadError(source)` is true, preventing tight retry loops from re-renders.

- Pass `{ forceRefresh: true }` to retry explicitly:
  `store.dispatch(load("featureSources", id, { forceRefresh: true }))`.
- If you are waiting for that forced retry to finish, call
  `whenFeatureSourcesSettled(store, "featureSources", [id], { after: "next-completion" })` **before** dispatching the
  forced load.

### Why are `If-None-Match` and `If-Modified-Since` not sent for cross-origin GeoJSON?

`fetchXhrJson` (`packages/core/src/js/lib/feature-sources/loaders/xhr-json-loader.ts`) deliberately attaches conditional
request headers only when the GeoJSON URL shares `window.location.origin` (`maySendConditionalHeaders`). Sending those
headers cross-origin turns a simple `GET` into a CORS preflight (`OPTIONS`) request, which fails on many static/CDN
hosts. Serve GeoJSON from the same origin (or via a host reverse proxy) if you want `304 Not Modified` revalidation in
the browser.

### How do I load WFS or OGC API Features?

- **OGC API Features:** Point `xhrJson(url)` at `/collections/{id}/items?f=json` (keep pagination limits and CORS in
  mind).
- **WFS:** Prefer exporting/proxying WFS to GeoJSON (`outputFormat=application/json&srsName=EPSG:4326`) for `xhr-json`
  feature sources, or inject `WFSFormat` into `ol-proxy` for a direct `VectorLayer` + `VectorSource` overlay.

See [Feature-source loading](feature-source-loading.md#wfs-and-ogc-api-features).

---

## Coordinates & Formatting

### Why does `formatLonLat` take `(lat, lon)` while `lonLatToWebMercator` takes `(lon, lat)`?

They serve different layers:

- `@mapsight/ui/helpers/geo` (`lonLatToWebMercator(lon, lat)`, `webMercatorToLonLat(x, y)`) follows **GeoJSON / GIS
  `(x, y) = (lon, lat)`** order.
- `@mapsight/ui/helpers/coordinates` (`formatLonLat(lat, lon)`, `formatCoordinateSpellings(lat, lon)`) formats
  **human-readable display text** (`"51.000000, 10.000000"` / `"51° 0′ 0.0″ N, 10° 0′ 0.0″ E"`), which conventionally
  lists latitude first.

Double-check argument order when passing coordinates extracted via `lonLatFromGeometry(feature)` (`{ lon, lat }`) into
display formatters.

---

## SSR & Hydration

### Why does a feature source stay stuck in `"loading"` after SSR hydration?

If the server timed out or rendered while a request was still in flight, the dehydrated JSON can contain
`isLoading: true`. Because no server HTTP request survives into the browser, `load()` would normally skip a source that
already looks `isLoading`.

`@mapsight/ui`'s `create()` automatically runs `sanitizeRehydratedState(reHydratedState)` to clear stale `isLoading`
flags, preserves the initial loading state via `withLoadingFeatureSources` for the first hydration pass, and resumes the
incomplete `resumeFeatureSourceIds` (member sources before `combined` sources) on the client. If you build a custom
hydration pipeline around `@mapsight/core` directly, call `sanitizeRehydratedState` before creating the client store.

### How can I reduce dehydrated SSR HTML payload size?

Pass `compactFeatureSourceIndexes: true` to `nodeEmbed()` (`@mapsight/ui/embed/node`). This runs
`compactFeatureSourceIndexes(state)` to drop derived `featureSources.*.ids` and `featureSources.*.featuresById` lookups
from `data-dehydrated-state` (keeping `data` intact); `@mapsight/core` rebuilds those indexes during client store
initialization before React mounts.

### Why do translations or filters leak across concurrent SSR requests?

Global singletons are shared across concurrent async renders in Node unless scoped per request. Wrap each server render
in `runWithMapsightRuntime(scope, fn)` (using `createMapsightRuntimeScope()`) and install an `AsyncLocalStorage`-backed
resolver via `setMapsightRuntimeScopeResolver(...)` (from `@mapsight/ui` / `@mapsight/ui-headless/runtime/ssr-context`),
plus `setFilterRegistryScopeResolver(...)` from `@mapsight/core` when using custom runtime filter registries.
