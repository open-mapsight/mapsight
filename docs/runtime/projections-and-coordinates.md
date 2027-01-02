# Projections and Coordinates

Getting coordinate reference systems (CRS) and axis order right is the most common source of bugs in web GIS
applications. This guide documents how Mapsight's OpenLayers runtime handles projections across views, GeoJSON feature
sources, OGC tile/WMS layers, and helper functions.

---

## Coordinate systems at a glance

| Layer / API                                                                      | Default CRS                        | Coordinate / parameter order                                             | Notes                                                                                            |
| -------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| OpenLayers `View` (`map.view`)                                                   | `EPSG:3857` (Web Mercator, meters) | `[x, y]` meters (or `[lon, lat]` degrees if `useGeographic()` is active) | `ol-proxy` `View` does **not** forward `projection` — the view itself always runs in `EPSG:3857` |
| `map.view.resolution`                                                            | `EPSG:3857`                        | Meters per pixel                                                         | **Always** in view projection units, even when `useGeographic()` is active                       |
| GeoJSON `FeatureCollection` (RFC 7946)                                           | `EPSG:4326` (WGS 84, degrees)      | `[lon, lat]` (`[east, north]`)                                           | Reprojected automatically into the view projection on read                                       |
| `VectorFeatureSource` (`options.projection`)                                     | Fallback when GeoJSON has no `crs` | Coordinates of the declared CRS                                          | Precedence: GeoJSON `crs` → `source.projection` → `EPSG:4326`                                    |
| `TileWMSSource` via `wms()` helper                                               | `EPSG:3857` (configurable)         | Depends on requested CRS & WMS version                                   | Pass `projection` (e.g. `"EPSG:25832"`) after registering it in `projections`                    |
| `@mapsight/ui/helpers/geo` (`lonLatToWebMercator`)                               | `EPSG:4326` ↔ `EPSG:3857`          | `(lon, lat)` → `[x, y]`                                                  | Matches GeoJSON `[lon, lat]` order                                                               |
| `@mapsight/ui/helpers/coordinates` (`formatLonLat`, `formatCoordinateSpellings`) | Display formatting (WGS 84)        | **`(lat, lon)`**                                                         | Human-readable latitude-first order — note the difference from GeoJSON `[lon, lat]`              |

---

## The map view always uses `EPSG:3857`

In `packages/core/src/js/ol-proxy/definitions/View.ts`, `View`'s `initialOptionMap` forwards `extent`, `center`,
`maxZoom`, `minZoom`, `properties`, `resolution`, `rotation`, and `zoom` — **not** `projection`. As documented in
`packages/core/src/js/lib/map/selectors.ts`:

> The Mapsight view is always created in the OpenLayers default projection (`EPSG:3857`); a `projection` key in the
> view state is not passed on to the view.

What this means in practice:

1. **Supply `map.view.center` and `map.view.extent` in `EPSG:3857` meters** (unless your application calls OpenLayers'
   `useGeographic()` before creating the map):

    ```ts
    import {fromLonLat} from "ol/proj";

    const view = {
    	center: fromLonLat([10.0, 51.0]), // [lon, lat] -> [x, y] meters
    	zoom: 13,
    };
    ```

2. **Development guard (`warnIfCenterIsInDegrees`):** In development mode (when `getUserProjection()` is unset and
   `zoom >= 5`), `WithMap` checks whether `center` falls within `[-180..180, -90..90]` and logs a console warning with
   the converted `EPSG:3857` meter values. Passing `[10.0, 51.0]` as raw meters places the camera within 52 meters of
   `[0, 0]` in the Atlantic Ocean.

3. **`useGeographic()` and Redux view selectors:**
   If a host calls `useGeographic()` from `ol/proj` before creating the map:
    - OpenLayers reports `center` and `extent` in `EPSG:4326` `[lon, lat]` degrees.
    - `WithMap` stores both `center` and `centerSnapshot: { center, projected }` (`view.getCenterInternal()`).
    - `viewSelector(state)`, `viewCenterSelector(state)`, and `viewExtentSelector(state)` in
      `@mapsight/core/lib/map/selectors` return coordinates in the active `getUserProjection()` (degrees) when set, or
      `EPSG:3857` meters otherwise.
    - `viewStateSelector(state)` and `viewCenterStateSelector(state)` in `@mapsight/core/lib/map/state-selectors` return
      the raw Redux slice without transforming for `getUserProjection()`.
    - `viewResolutionSelector(state)` **always** returns view projection units (`EPSG:3857` meters per pixel), never
      degrees per pixel.

---

## Registering custom projections with `proj4`

Mapsight has built-in `proj4` integration via `ProjectionsController`
(`packages/core/src/js/lib/projections/controller.ts`). Both `ProjectionsController.init()` and
`BaseMapController.init()` call `ol/proj/proj4#register(proj4)` so every registered CRS is immediately available to
OpenLayers sources, formats, and `transform()`.

Configure custom projections in the top-level `projections` slice (validated by `projectionsConfigSchema` in
`@mapsight/core/lib/projections/schema`):

```ts
const config = {
	projections: [
		// Register ETRS89 / UTM zone 32N
		[
			"EPSG:25832",
			"+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs",
		],
		// Register ETRS89 / UTM zone 33N
		["EPSG:25833", "+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs"],
		// Register DHDN / 3-degree Gauss-Kruger zone 3
		[
			"EPSG:31467",
			"+proj=tmerc +lat_0=0 +lon_0=9 +k=1 +x_0=3500000 +y_0=0 +ellps=bessel +units=m +no_defs",
		],
	],
};
```

Each entry in `projections` is either:

- A tuple `[code, proj4Def]` — calls `proj4.defs(code, proj4Def)` and re-registers with OpenLayers.
- A bare string `"EPSG:..."` — asserts that `code` is already registered in `proj4`; if missing, `ProjectionsController`
  logs `mapsight: no definition for the projection "…". Use ["…", "+proj=…"] in projections`.

You can also update projections dynamically at runtime via `store.dispatch(set(["projections"], [...]))`, and access the
shared `proj4` instance via `ProjectionsController.getProj4()`.

> **Order matters:** `createDefaultControllers` initializes `projections` before `map`, so configured `proj4`
> definitions are registered before layers parse GeoJSON or request regional WMS/WMTS grids.

---

## How GeoJSON feature sources resolve projections

When `VectorFeatureSource` loads a GeoJSON `FeatureCollection` from `FeatureSourcesController`,
`SharedReadonlyVectorFeatureSource._readFeatures()`
(`packages/core/src/js/lib/map/lib/VectorFeatureSource/SharedReadonlyVectorFeatureSource.ts`) determines `dataProjection`
using this exact precedence order:

1. **Legacy named `crs` on the GeoJSON object** (`data.crs != null`) — parsed via `GeoJSONFormat#readProjection(data)`.
   (Note: RFC 7946 deprecated the `crs` member, but legacy municipal exports still emit it.)
2. **`VectorFeatureSource`'s configured `projection` option** (`options.projection`, stored as `_externalProjection`).
3. **OpenLayers `GeoJSONFormat` default** (`EPSG:4326`).

OpenLayers then reprojects every geometry from `dataProjection` into `featureProjection`, which is the map view's
projection (`internalProjection`, falling back to `"EPSG:3857"`).

```ts
import {interactiveFeatures} from "@mapsight/ui/config/map/layers";

// GeoJSON exported in EPSG:25832 without a legacy `crs` member:
// 1. Register EPSG:25832 in `projections`.
// 2. Declare `projection: "EPSG:25832"` on the VectorFeatureSource options.
const layer = interactiveFeatures("regional-pois", true, {}, "features", {
	projection: "EPSG:25832",
});
```

If you publish standard RFC 7946 GeoJSON in `EPSG:4326` `[lon, lat]`, omit `projection` — reprojection to `EPSG:3857`
happens automatically.

---

## Axis order pitfalls

1. **GeoJSON (RFC 7946) is strictly `[longitude, latitude]`** (`[x, y]`, easting then northing). Swapping to
   `[lat, lon]` places European features in East Africa or the Indian Ocean.
2. **Coordinate helper signatures differ by purpose:**
    - `@mapsight/ui/helpers/geo` (re-exported from `@mapsight/ui-headless/helpers/geo`) uses **longitude-first**
      signatures for math and extents:
        - `lonLatToWebMercator(lon, lat)` → `[x, y]` (clamps latitude to Web Mercator's `±85.05112877980659°`)
        - `webMercatorToLonLat(x, y)` → `[lon, lat]`
        - `lonLatBbox(bbox)` / `getGeoJsonFeatureBounds(feature)` → `[west, south, east, north]` (supports 2D 4-element and
          3D 6-element GeoJSON bboxes)
        - `lonLatFromGeometry(feature)` → `{ lon, lat } | null`
        - `mapExtentFromFeature(feature)` / `mapExtentFromFeatures(features)` → Web Mercator `[minX, minY, maxX, maxY]`
          ready for `animate({ bounds })`
    - `@mapsight/ui/helpers/coordinates` (re-exported from `@mapsight/ui-headless/helpers/coordinates`) uses
      **latitude-first** signatures for user-facing display strings:
        - `formatLonLat(lat, lon)` → `"51.000000, 10.000000"`
        - `formatCoordinateSpellings(lat, lon)` → `{ decimal, decimalDegrees, dms, text }`
3. **WMS 1.3.0 vs. WMS 1.1.1 axis order:** OpenLayers automatically handles WMS 1.3.0 `CRS=EPSG:4326` (`lat, lon`)
   axis swapping and `CRS` vs. `SRS` parameter naming inside `TileWMSSource`, provided the `projection` passed to
   `wms(url, params, projection, ...)` or `wmsCapabilitiesToLayers(xml, { projection })` matches the server's supported
   CRS and is registered if non-standard.

---

## Extents, padding, and resolution helpers

Mapsight provides projection-aware extent and zoom helpers across `@mapsight/core` and `@mapsight/lib-ol`:

| Helper                                                        | Import path                                                                              | Behavior                                                                                                                                                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fitToExtent(map, extent, options)`                           | `@mapsight/lib-ol/map/fitToExtent`                                                       | Fits `map.getView()` to a finite extent with `DEFAULT_FIT_DURATION` (`300` ms), `DEFAULT_FIT_PADDING` (`[60, 100, 60, 100]`), `DEFAULT_FIT_MAX_ZOOM` (`17`), `keepZoom`, and `skipIfInView` |
| `fitToFeature` / `fitToFeatures`                              | `@mapsight/lib-ol/map/fitToFeature`, `fitToFeatures`                                     | Computes feature extent(s) and delegates to `fitToExtent`                                                                                                                                   |
| `centerOnFeature` / `centerOnFeatures`                        | `@mapsight/lib-ol/view/centerOnFeature`, `centerOnFeatures`                              | Centers the view without changing zoom                                                                                                                                                      |
| `getMinZoomFittingContentInView(w, h, viewW, viewH, options)` | `@mapsight/lib-ol/view/getMinZoomFittingContentInView`                                   | Computes minimum zoom so a content extent fits inside a viewport (defaults: `projectionCode = "EPSG:3857"`, `tileSize = 256`, `zoomFactor = 2`, `minZoom = 0`)                              |
| `calculateViewExtent(center, resolution, rotation, size)`     | `@mapsight/core/lib/map/state-selectors`                                                 | Computes `[minX, minY, maxX, maxY]` in view projection units (handles rotated views)                                                                                                        |
| `viewExtentSelector(mapState)`                                | `@mapsight/core/lib/map/selectors`                                                       | Memoized visible extent in `getUserProjection()` or `EPSG:3857`; returns `undefined` until mounted (`size`, `center`, `resolution` present)                                                 |
| `combineExtents` / `isFiniteExtent` / `getCentroid`           | `@mapsight/lib-ol/extents/combineExtents`, `extent/isFiniteExtent`, `extent/getCentroid` | Safe extent aggregation and guards against `Infinity` / empty extents                                                                                                                       |

### OGC WMS and WMTS capabilities projection selection

- `wmsCapabilitiesToLayers(xml, options)` (`@mapsight/ui/config/ogc/wms`) inspects WMS `GetCapabilities` XML and builds
  `TileLayer` + `TileWMSSource` definitions.
- `wmtsCapabilitiesToLayers(xml, options)` (`@mapsight/ui/config/ogc/wmts`) defaults to `projection: "EPSG:3857"`,
  matches equivalent `TileMatrixSet` CRS entries (using OpenLayers' `getProjection` and `equivalent`), preserves the
  matrix set's exact CRS for tile-grid construction, and returns serializable `TileLayer` + `WMTSSource` definitions
  (remember to inject `WMTSSource` into `ol-proxy` before mounting).
