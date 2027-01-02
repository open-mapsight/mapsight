# Core Concepts

Mapsight separates **declarative map state** from **imperative OpenLayers rendering**. Application code, CMS configs,
and React components read and mutate plain JSON state in a Redux store; controllers reconcile that state with live
OpenLayers instances in the browser and stay inert on the server.

---

## Architecture overview

```mermaid
flowchart LR
  Host["Host page / React SPA / CMS embed"] --> UI["@mapsight/ui create() / browserEmbed() / nodeEmbed()"]
  UI --> Store["Redux Store (createMapsightStore)"]
  Store --> FS["FeatureSourcesController"]
  Store --> Proj["ProjectionsController (proj4)"]
  Store --> MapC["MapController + With* mixins"]
  Store --> Other["List / Filter / FeatureSelections / UserGeolocation"]
  MapC --> Proxy["ol-proxy (DependencyManager + updateProxyObject)"]
  Proxy --> OL["OpenLayers Map, View, Layers, Sources, Interactions"]
  Style["@mapsight/vector-style-compiler + @mapsight/lib-ol"] --> MapC
  FS -->|"SharedReadonlyVectorFeatureSource"| OL
```

For the full Redux reducer/path-action mechanics, also see
[`packages/core/docs/REDUX_ARCHITECTURE.md`](../../packages/core/docs/REDUX_ARCHITECTURE.md).

---

## Store, controllers, and path actions

### Creating the store

`@mapsight/core` exposes `createMapsightStore(controllers, appReducers, preLoadedState, appEnhancer, options)` in
`packages/core/src/js/index.ts`.

- Each entry in `controllers` owns one top-level Redux slice named by its key and implements `BaseController`.
- `createMapsightStore` wraps every controller's reducer with `createFilteredReducerForPath` (from `@mapsight/lib-redux`)
  so path-targeted actions only run against the matching slice.
- Middleware installed by core includes batched actions (`redux-batched-actions`), prefixed async dispatch
  (`enableAsyncDispatch`), controlled dispatch/observation (`enableControlledDispatchAndObserve`), and the feature-source
  refresh scheduler (`createRefreshScheduleMiddleware`).
- `options.extraArgument` is passed as the third argument to Mapsight async thunks (used by `@mapsight/ui` to inject
  `featureSourceCache`, `featureSourceRevision`, and server details).
- `options.future` enables next-major opt-in behavior per store (such as `v15_unsetRemovesKey`).

In `@mapsight/ui`, `createDefaultControllers(context)` (`packages/ui/src/js/controllers/defaults.ts`) registers the
eight standard controllers:

| Slice key           | Controller class              | Responsibility                                                                     |
| ------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| `projections`       | `ProjectionsController`       | Registers `proj4` projection definitions with OpenLayers                           |
| `map`               | `MapController`               | Owns OpenLayers `Map`, `View`, layers, overlays, interactions, animations, styling |
| `featureList`       | `ListController`              | Feature list sorting, paging, and view bindings                                    |
| `timeFilter`        | `FilterController`            | Time-window filtering (wired with `timeFilter`)                                    |
| `tagFilter`         | `FilterController`            | Tag filtering (wired with `createTagFilterFunction()`)                             |
| `userGeolocation`   | `UserGeolocationController`   | Browser geolocation tracking                                                       |
| `featureSources`    | `FeatureSourcesController`    | GeoJSON loading, HTTP caching, refresh schedules, local edits, undo/redo           |
| `featureSelections` | `FeatureSelectionsController` | Selected, preselected, and highlighted feature IDs                                 |

### Controlled vs. uncontrolled actions

Path actions in `@mapsight/core/lib/base/actions` (`set`, `setAll`, `merge`, `mergeAll`, `mergeConfig`, `unset`,
`removeKey`, `addTo`, `removeFrom`) target any path inside a controller slice.

To prevent feedback loops when OpenLayers reports user pan/zoom back into Redux:

- **Uncontrolled actions** (dispatched by host code, React UI, or plugins) notify controller observers
  (`getAndObserveUncontrolled` / `getAndSubscribeUncontrolled`) so the controller updates OpenLayers.
- **Controlled actions** (wrapped with `controlled(action)`, carrying `CONTROLLED_ACTION_FLAG`) represent changes that
  originated from OpenLayers itself (for example, `WithMap` syncing `center`, `zoom`, `resolution`, and `rotation` after
  a drag). Uncontrolled observers skip them while Redux state and React selectors still update.
- `quiet(action)` (`QUIET_ACTION_FLAG`) marks high-frequency state syncs (such as view movement) so persistence or
  DevTools predicates can filter them.

---

## `ol-proxy` and declarative layers

Map configuration objects (`map.view`, `map.layers.*`, `map.controls.*`, `map.interactions.*`) are plain JSON
**descriptions** of the form `{ type, options?, metaData? }`.

The `ol-proxy` subsystem (`packages/core/src/js/ol-proxy/index.ts`) turns descriptions into OpenLayers objects via:

- `DependencyManager` and its singleton `di`, which map string `type` names (such as `"TileLayer"`, `"VectorLayer"`,
  `"VectorFeatureSource"`, `"TileWMSSource"`) to OpenLayers constructors plus `optionMap` (mutable setters) and
  `initialOptionMap` (constructor-only options).
- `updateProxyObject(...)`, which diffs `oldDefinition` against `newDefinition`:
    - If an `optionMap` property changes, it calls the OpenLayers setter in place.
    - If the `type` changes or an `initialOptionMap`-only property changes, it removes the old OpenLayers object and
      constructs a replacement.

### Default vs. opt-in `ol-proxy` definitions

`WithMap` always injects `Map` and `View`. In `@mapsight/ui`, `createOlProxyPlugin`
(`packages/ui/src/js/plugins/common/ol-proxy.ts`) injects only a minimal bundle-friendly default set during `afterInit`:

- **Layers:** `TileLayer`, `VectorLayer`, `VectorOverlayLayer`
- **Sources:** `VectorSource`, `TileWMSSource`, `OsmSource` (`OSMSource`), `VectorFeatureSource`
- **Formats:** `GeoJSONFormat`
- **Interactions:** `SelectInteraction`, `DragPanInteraction`, `DoubleClickZoomInteraction`, `PinchZoomInteraction`,
  `MouseWheelZoomInteraction`, `KeyboardPanInteraction`, `KeyboardZoomInteraction`

Additional definitions live under `@mapsight/core/ol-proxy/definitions/{layer,source,format,interaction,control}/*`
(for example `VectorTileLayer`, `VectorTileSource`, `MVTFormat`, `WMTSSource`, `XYZSource`, `WFSFormat`,
`ClusterSource`, `MapboxVectorLayer`, `LazyMapboxVectorLayer`, `WebGLVectorLayer`). Register them explicitly via
`createOlProxyPlugin({ dependencies: [...] })` or `di.injectDefinitions([...])`.

---

## Map runtime: `MapController` and mixins

`MapController` (`packages/core/src/js/lib/map/controller.ts`) extends `BaseMapController` (which registers `proj4` with
OpenLayers on `init()`) and composes focused capability mixins:

| Mixin                                                           | Responsibility                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WithMap`                                                       | Creates the OpenLayers `Map` and `View` (browser only — skipped when `typeof document === "undefined"`), syncs `view` changes back into Redux via throttled `controlled` actions, and warns in dev if `center` looks like degrees (`warnIfCenterIsInDegrees`) |
| `WithLayers`                                                    | Reconciles `map.layers` descriptions into OpenLayers layers via `ol-proxy`, binds `VectorFeatureSource` layers to the store, and wires style functions                                                                                                        |
| `WithLayerOverlays`                                             | Manages selection/highlight overlay layers (initialized before `WithLayers` so initial selections apply cleanly)                                                                                                                                              |
| `WithVisibleLayers`                                             | Tracks `visibleLayers` ordering and dependent layer visibility                                                                                                                                                                                                |
| `WithStyleFunction`                                             | Holds the compiled `MapsightStyleFunction`, merges `_defaultStyleEnv` + layer env + live view state (`zoom`, `resolution`, `rotation`, `size`), and propagates `allowedProps` (`corePropertyKeys`)                                                            |
| `WithClusterFeatureFunction`                                    | Customizes cluster feature property aggregation                                                                                                                                                                                                               |
| `WithControls` / `WithInteractions` / `WithFeatureInteractions` | Reconciles controls, navigation interactions, and pointer/hover/select interactions (`mousedown`, `touch`, `mouseover`)                                                                                                                                       |
| `WithAnimations` / `WithSize`                                   | Handles `ANIMATE`, `FIT_MAP_VIEW_TO_LAYER_SOURCE_EXTENT`, `FIT_MAP_VIEW_TO_LAYER_FEATURE`, `UPDATE_SIZE`, and `prefers-reduced-motion`                                                                                                                        |
| `WithMounting` / `WithCursor`                                   | Attaches the OpenLayers `Map` to a DOM target element and manages map pointer cursor classes                                                                                                                                                                  |

### Headless and alternative renderers

- `HeadlessMapController` (`packages/core/src/js/lib/map/headless-controller.ts`) maintains the same `map` state slice
  (`layers`, `visibleLayers`, commands) without importing or constructing an OpenLayers canvas. It backs non-OpenLayers
  renderers such as `@mapsight/maplibre` (MapLibre GL JS) and `@mapsight/react-native`.
- `@mapsight/ol-bitmap` renders OpenLayers Canvas-2D maps to PNG buffers directly in Node (for example Open Graph cards
  in `POST /v1/og`).

---

## Vector style compiler and expression hooks

Mapsight vector layers are styled by a `MapsightStyleFunction` (`@mapsight/lib-ol/style/styleFunction`):

```ts
export type MapsightStyleFunction = ((
	env: MapsightStyleFunctionEnv,
	feature: FeatureLike,
) => Array<Style> | Style | undefined) & {
	allowedProps?: Array<string> | false;
};
```

1. **Compile time (`@mapsight/vector-style-compiler`):** Compiles a CSS/SCSS subset (supporting attribute selectors
   `[prop="val"]`, pseudo-states like `:selected`, `#styleName` blocks, `attr(...)` expressions, and custom properties)
   into a JavaScript module:
    - Default mode (`vector-style-compiler styles.scss --name styles --output src/generated`) outputs an OpenLayers
      `styleFunction` wrapped with `createCachedStyleFunction` (`@mapsight/lib-ol/style/createCachedStyleFunction`).
    - `--declarations` / `compileStyleDeclarations(css, { onWarning })` emits renderer-independent grouped style
      declarations used by `@mapsight/maplibre`.
2. **Runtime caching (`createCachedStyleFunction`):** Uses multi-level `ol/structs/LRUCache` caches keyed by `env` hash,
   filtered feature properties (`allowedProps`), geometry type, and `styleName`. Optional `metricsCollector` reports
   level-1/level-2 cache hits and materialization timings.
3. **Runtime environment hooks (`WithStyleFunction`):**
    - `mapController.setStyleFunction(styleFunction)` registers the compiled style function and extracts
      `corePropertyKeysFromAllowedProps(styleFunction.allowedProps)` so `updateFeaturesInSource` only copies properties
      the stylesheet actually reads (plus identity/geometry keys) onto OpenLayers features.
    - `mapController.setDefaultStyleEnv(env)` patches shared variables (for example `{ imagesUrl }`) merged into every
      style invocation before layer `env` and live view metrics (`zoom`, `resolution`, `rotation`, `size`).

---

## Host integration (`@mapsight/ui`)

`@mapsight/ui` coordinates store setup, controllers, plugins, and rendering through three main entrypoints:

- `create(container, styleFunction, baseMapsightConfig, createOptions, isServer)` (`packages/ui/src/js/index.ts`):
  Builds `MapsightUiContext` (`store`, `render()`, `renderAsync()`, `controllers`, `plugins`, `initialState`).
- `browserEmbed(options)` (`packages/ui/src/js/embed/browser.ts`): Browser mount helper for CMS/host snippets. Reads
  `data-dehydrated-state` from the container element (if `createOptions.reHydratedState` is not already set), clears the
  attribute, wires `browserDomRenderer`, and invokes `create()` + initial `render({})`.
- `nodeEmbed(options)` (`packages/ui/src/js/embed/node.ts`): Server-side counterpart using `serverStringRenderer` and
  `isServer = true`. Exposes `render()`, `renderAsync()`, `getDehydratedState()`, and `emitFragment({ id, className,
attributeName })`.

### Plugin lifecycle phases

Plugins passed via `createOptions.plugins` extend behavior without forking core:

| Phase          | Timing                                                       | Common uses                                                                        |
| -------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `afterInit`    | Before `createMapsightStore`                                 | Register `ol-proxy` definitions (`createOlProxyPlugin`), adjust `initialState`     |
| `afterCreate`  | Immediately after store creation                             | Subscribe to store slices, bind external feature sources, dispatch initial actions |
| `beforeRender` | Right before first render (`renderAsync` awaits async hooks) | Preload GeoJSON sources on the server before emitting SSR HTML                     |
| `afterRender`  | After initial paint / hydration                              | Restore browser-only state (`localStorage`) without causing hydration mismatches   |

---

## SSR boundary and hydration

Server-side rendering runs the **same Redux store and React component tree** without creating an OpenLayers map:

1. **No DOM map on server:** `WithMap.init()` exits early when `typeof document === "undefined"`. For legacy code that
   needs a minimal DOM shim in Node, `@mapsight/core/env/ssr-simulated-browser` provides a `JSDOM`-backed shim, while
   `create(..., isServer = true)` always enforces server limits (`detailsUrlOrigins`, `suspendRefresh` so polling timers
   never start on the server).
2. **Per-request runtime isolation:** Concurrent SSR servers isolate translations, site config, and filter registries
   per request using `createMapsightRuntimeScope`, `runWithMapsightRuntime`, and `setMapsightRuntimeScopeResolver` (with
   Node's `AsyncLocalStorage`), alongside `createFilterRegistry` / `runWithFilterRegistry` in `@mapsight/core`.
3. **Dehydration (`nodeEmbed`):**
    - `getDehydratedState()` verifies JSON serializability, clears in-flight `app` fetch flags (`clearInFlightAppFetches`),
      and marks server deletions (`markServerSnapshot`).
    - Passing `compactFeatureSourceIndexes: true` runs `compactFeatureSourceIndexes(state)` to omit derived
      `featureSources.*.ids` and `featureSources.*.featuresById` from the wire payload; `@mapsight/core` rebuilds those
      indexes during store initialization on the client.
    - `emitFragment()` wraps the rendered HTML and JSON state in a container element with `data-dehydrated-state`.
4. **Rehydration (`browserEmbed` / `create`):**
    - `sanitizeRehydratedState(state)` resets any `featureSources.*.isLoading` flags captured mid-flight on the server and
      returns `resumeFeatureSourceIds` (member sources before `combined` sources) so the browser resumes incomplete loads
      instead of stalling forever.
    - `withLoadingFeatureSources(state, loadingFeatureSourceIds)` preserves the server's loading UI during the initial
      hydration pass so React hydration matches the server HTML.
5. **HTTP sidecar (`@mapsight/ssr-sidecar`):** Packages the Node 24 SSR boundary behind an internal HTTP service with
   `GET /health`, `POST /v1/render`, `POST /v1/og`, and `POST /purge` (see
   [SSR and state hydration](../integration/SSR_HYDRATION.md) for deployment details).
