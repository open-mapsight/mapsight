# Map Runtime Documentation

> **Scope:** Developer reference for Mapsight's map runtime, coordinate and projection pipeline, GeoJSON/vector data
> loading, styling hooks, and SSR boundary. Every API, option, and file path below reflects the current monorepo
> packages (`@mapsight/core`, `@mapsight/lib-ol`, `@mapsight/ui`, `@mapsight/ui-headless`,
> `@mapsight/vector-style-compiler`, and `@mapsight/ssr-sidecar`).

Modeled on OpenLayers' topic guides, each document focuses on one runtime layer and links directly to source modules
and integration guides.

---

## Guides

| Guide                                                         | What you will learn                                                                                                                                                                             |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Core concepts](concepts.md)                                  | Declarative Redux store, controllers, `ol-proxy`, `MapController` mixins, compiled vector styles, `@mapsight/ui` host integration, and the SSR hydration boundary                               |
| [Projections and coordinates](projections-and-coordinates.md) | `EPSG:3857` view defaults, `EPSG:4326` GeoJSON axis order, `proj4` registration via `ProjectionsController`, `useGeographic()`, extent/resolution helpers, and OGC CRS handling                 |
| [Feature-source loading](feature-source-loading.md)           | GeoJSON `FeatureSourcesController` (`xhr-json`, `noop`, `local`, `combined`), WFS and OGC API Features patterns, vector tiles, clustering, HTTP caching, polling/backoff, and load/error states |
| [Map and GeoJSON FAQ](map-and-geojson-faq.md)                 | Practical troubleshooting for blank maps, coordinate order, projection mismatches, missing feature IDs, style property filtering, `ol-proxy` injection, CORS, and SSR hydration                 |

---

## Package map

| Package                                      | Role in the map runtime                                                                                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mapsight/core`                             | Framework-agnostic Redux store (`createMapsightStore`), controllers (`MapController`, `HeadlessMapController`, `FeatureSourcesController`, `ProjectionsController`, …), path actions, and `ol-proxy`                            |
| `@mapsight/lib-ol`                           | OpenLayers utilities: geometry/extent/coordinate helpers, `fitToExtent`, `getMinZoomFittingContentInView`, `cluster`, and cached style runtime (`createCachedStyleFunction`, `MapsightStyleFunction`)                           |
| `@mapsight/vector-style-compiler`            | Build-time CSS-subset compiler producing cached OpenLayers style functions or renderer-independent declarations                                                                                                                 |
| `@mapsight/ui-headless`                      | Platform-agnostic config builders (`layers`, `sources`), coordinate/GeoJSON helpers (`@mapsight/ui-headless/helpers/geo`, `coordinates`), runtime scope (`MapsightRuntimeScope`), and React hooks (`useFeatureSourceLoadState`) |
| `@mapsight/ui`                               | React web UI, `create()`, `browserEmbed()`, `nodeEmbed()`, default controllers/plugins (`createDefaultControllers`, `createOlProxyPlugin`), and re-exported config/geo helpers                                                  |
| `@mapsight/ssr-sidecar`                      | Node 24 HTTP sidecar (`POST /v1/render`, `POST /v1/og`, `POST /purge`) for host CMS server-side rendering                                                                                                                       |
| `@mapsight/maplibre` / `@mapsight/ol-bitmap` | Optional alternative renderers: MapLibre GL JS browser renderer and headless Node Canvas-2D PNG bitmap renderer                                                                                                                 |

---

## Related documentation

- [Documentation hub](../README.md)
- [Redux architecture (`@mapsight/core`)](../../packages/core/docs/REDUX_ARCHITECTURE.md)
- [Feature sources integration guide](../integration/FEATURE_SOURCES.md)
- [Feature source load lifecycle](../integration/FEATURE_SOURCE_LOAD_LIFECYCLE.md)
- [OGC overlay layers (WMS / WFS)](../integration/OGC_LAYERS.md)
- [SSR and state hydration](../integration/SSR_HYDRATION.md)
- [Configuration reference](../integration/CONFIG_REFERENCE.md)
- [Custom interfaces and `ol-proxy` extension](../integration/CUSTOM_INTERFACE.md)
