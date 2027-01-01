# @mapsight/core

## 14.13.1

### Patch Changes

- 2f97256: Bump dependencies from Dependabot ([#651](https://github.com/open-mapsight/mapsight/pull/651)):

    - `@reduxjs/toolkit` `^2.16.0` → `^2.17.0` (minor)

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `vite` `^8.4.4` → `^8.4.5` (patch)

- Updated dependencies [`2f97256`]:
    - `@mapsight/lib-redux@2.4.3 → 2.4.4` (patch)

## 14.13.0

### Minor Changes

- 0676308: Calmer live data for feature sources with `doRefresh` and `timer`:

    - **Longer waits after errors.** After each failed refresh, a source waits twice as long as before, up to eight times the interval but at most five minutes (or one interval, if that is longer), plus a random part of up to 20 percent. It follows `Retry-After` for the status codes 429 and 503. The first success brings back the normal interval. This needs no setting. A source can therefore recover later than before, at most by five minutes and the random part unless the server asks for more. `load(…, {forceRefresh: true})` still asks at once.
    - **Changes take effect at once.** A new `timer` applies to the running wait, and a new URL no longer waits for the answer of the old one. A source that is switched off with `doRefresh: false` continues when it is switched on again, also after a long time. As before, it needs a new `load()` if something loaded it in between.
    - **Pause in hidden pages.** Set `pauseWhenHidden: true` on a source to stop refreshing in background tabs. If a refresh is due when the visitor comes back, it starts at once. Without the setting, sources keep refreshing as before.
    - **Age of the data.** Set `staleAfter` (milliseconds) on a source to show a small line on the map: "Data loaded: 14:05", and "Data may be out of date" once the last successful load is older than that. Screen readers announce only the change between the two. Replace the line with the component slot `MapOverlayDataAge`, or build your own with the hook `useDataAge()`.

    `xhrJsonRefreshing(url, timer, {pauseWhenHidden, staleAfter})` accepts the new settings. The state of a source has a new field `loadedAt`. Unlike `lastUpdate`, it does not change with edits. Development builds warn about settings that have no effect.

### Patch Changes

- 9b33f7b: - The search field of the list no longer clears a search text that was set before the field appeared, for example on server-rendered pages. It also no longer reports such a text to analytics as a search of the visitor.
    - A dialog that opens from a control on the map reacts to clicks.
    - The tag filter and the counts of the tag switcher no longer fail for groups and tags with names such as `constructor`.
    - The options of the list also offer to reset the filters if the chosen tags belong to another source than that of the tag switcher.
    - If the link to a place cannot be copied, the dialog says so. Before, only screen readers got the message.
- 0676308: The options `timer` and `doRefresh` of a `VectorTileSource` now work. Before, they were ignored if they came from the layer configuration, so the tiles were loaded only once. **If your configuration contains both, the map now requests its visible tiles again in that interval.** OpenLayers removes the shown tiles when it reloads them, so such a layer can flicker, or stay empty while its server is down. Remove the two options if you do not want that.

    The interval starts when the map asks for tiles. Hidden pages, hidden layers and unmounted maps request nothing. The source waits longer if all tiles fail, and keeps the shown tiles while the browser is offline. It stops when `timer` or `doRefresh` is switched off or removed, or when no layer uses it any more.

## 14.12.0

### Minor Changes

- c4dc710: Development builds now explain common config mistakes that used to end in an empty map without a message: misspelled keys and option names, layers and lists that refer to a feature source that does not exist, remote sources without a URL, values of the wrong type, unknown OpenLayers types, missing plugins, and a map center in degrees. Messages suggest the right name. What a config does has not changed, and production builds only log what they logged before.

    `validateMapsightConfig()` accepts `isPartial: true` for configs that update an existing state. `@mapsight/core/schema` exports `getConfigProblems()` and `formatConfigProblems()`.

- 53c7738: Refreshing feature sources (`xhrJsonRefreshing`, `doRefresh` with `timer`) now fetch at the configured interval. Before, small sources fetched only every second time, larger ones often stopped after the first response, and sources whose responses took longer than the interval never showed data. **Expect at least twice as many requests as before**, and check that the configured intervals suit your server.

    A refresh waits for a running request of its source, for at most a minute.

    `<Instance>` stops the refreshing of its sources when it unmounts. New actions `suspendRefresh()` and `resumeRefresh()` do the same for stores that a host creates itself.

### Patch Changes

- 7820ec8: Make `showExpansion` optional in the `ClusterOptions` type. Since 14.11.0, TypeScript rejected complete options objects written for older versions. `setClusterFeaturesOptions()` now also accepts only some of the options, as it already did at runtime.
- 75a6023: `projections` in the config now works. Each entry is `[code, definition]` with a proj4 string, for example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`. Before, Mapsight ignored the setting, and hosts had to call `proj4.defs()` and `register()` themselves. That still works.

    A code without a definition, such as `["EPSG:25832"]`, now logs a warning if proj4 does not know it.

- 60c30a4: The list stays on a page that exists. Before, a list built with `createFeatureListSelector()` or `usePaginatedFilteredFeatures()` was empty if a filter left fewer pages than the current one.

    If a visitor switches off the layer that fills the list, the list is now empty and shows "no list selected". Before, it kept the entries of that layer.

- 24eed25: Hovering or selecting a feature on an OpenLayers map no longer reads, filters and clusters all features of every layer again. Only the features that are or were selected, and the clusters around them, get their new state. Layers still redraw so styles can respond to selections in other layers.
- 5b98958: Install the type packages that the published types need: `@types/geojson`, `@types/lodash`, `@types/react-modal` and `@redux-devtools/extension` (types only, nothing of it ends up in your bundle). Without them, GeoJSON types silently became `any`, and TypeScript projects that check libraries (`skipLibCheck: false`) did not compile.

    `@types/react-redux` is no longer installed, because `react-redux` 9 has its own types. If you installed `@redux-devtools/extension` only for `@mapsight/core`, you can remove it.

- ac8a0a3: Fix React Native apps that did not start because Hermes rejects `import.meta`, which the development check of `@mapsight/core` contained.
- b52a539: A feature with an invalid geometry no longer hides its whole layer. The map leaves out only the features it cannot read and names them in a console warning. Before, nothing was shown and nothing was logged.
- 7227671: Messages in the console now point to real problems. In development, a style name that the compiled style sheet does not have gets a warning with the names it has; so far such a layer often just stayed invisible. Server rendering and a normal start no longer log errors such as "Could not initialize WithInteractions" or "mount failed, no target", and debug output such as "UPDATE MAP SIZE ON RENDER" is gone.
- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`7227671`]:
    - `@mapsight/lib-ol@4.4.5 → 4.4.6` (patch)

## 14.11.0

### Minor Changes

- 957b8ee: Add the opt-in `showExpansion` option to `clusterFeaturesOptions`. A selected cluster is replaced with its features at once, so that the zoom pulls them apart. The area they cover appears below them and fades out shortly after the zoom. With `prefers-reduced-motion`, and while the map has visible keyboard focus, the area stays until the user zooms or selects something else.

    `features/cluster` styles the area. Set `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_FILL_COLOR` and `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_STROKE_COLOR` to change its colors. Vector styles that do not use `@mapsight/traffic-style` need a rule for `[clusterExpansionArea]`.

- ace76c6: Open and close the details panel without flicker or judder of the map.

    - Draw a map resize in the same frame. The map no longer shows a blank strip or an off-centre canvas for one frame while its container changes size.
    - Draw the map once instead of in every frame while the docked panel or the details bottom sheet animates. `MapController.holdSize()` keeps the map at a fixed size for the duration of such an animation.
    - Keep the map in place while the panel covers or uncovers it, instead of moving both at once. A fit or centring that the selection requests starts after a panel on the left has opened, and along with a panel at the bottom. As before, a fit skips places that are already in view.

### Patch Changes

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `vite` `^8.4.1` → `^8.4.4` (patch)

- 26ff2c3: React to a selection at once and open the details panel more smoothly on slow devices.

    - Highlight the selected place first, then render and open the docked panel or the details bottom sheet. The map no longer has to redraw while the panel starts to move.
    - Move the focus into the details after their first paint, about two frames later than before. Details that replace others still take the focus at once.
    - `MapController.holdSize()` accepts the space that the map will lose as `padding`. Fits then start during the hold and aim at the space that remains.
    - `skipIfInView` takes the padding of the view into account, like the fit itself does.

- Updated dependencies [`26ff2c3`]:
    - `@mapsight/lib-ol@4.4.4 → 4.4.5` (patch)

## 14.10.0

### Minor Changes

- 2ce68fe: Decouple module-level SSR state for concurrent rendering across `@mapsight/core`, `@mapsight/ui-headless`, and `@mapsight/ui`. Adds isolated `FilterRegistry` scoping (`createFilterRegistry`, `runWithFilterRegistry`, `setFilterRegistryScopeResolver`) in `@mapsight/core` and per-request `MapsightRuntimeScope` isolation (`createMapsightRuntimeScope`, `runWithMapsightRuntime`, `setMapsightRuntimeScopeResolver`, `getSiteConfig`, `setSiteConfig`, `MapsightRuntimeProvider`, `useMapsightRuntime`, `useDocumentLanguage`, `useTranslate`, `useSiteConfig`) in `@mapsight/ui-headless` and `@mapsight/ui`, keeping existing APIs backwards compatible and browser/React-Native safe with zero `node:*` runtime imports. Concurrent SSR hosts invoking imperative APIs (`registerTranslations`, `translate`, `siteConfig`, `addFilterFunction`) across `await` boundaries (such as async plugin hooks) should install an `AsyncLocalStorage`-backed resolver via `setMapsightRuntimeScopeResolver` in addition to passing `runtimeScope`.
- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Bind custom maps with typed camera commands, filtered feature layers, selection events and view feedback. Both map controllers now resolve dependent layers in one pass and switch exclusive base layers. Headless views respect zoom, resolution and extent limits. Feature fits support all GeoJSON geometries, and disabling list sorting preserves filtering.
- 57f74cd: `getGeolocation(options, onResult)` accepts an optional callback for each request. Only the latest request updates shared state, but each callback receives its own WGS84 `{longitude, latitude}` or `{error}`. The `GeolocationResult` type is exported from `@mapsight/core/lib/user-geolocation/actions`. Synchronous browser failures now report `ERROR_UNKNOWN`.

### Patch Changes

- 3d34589: Fix feature-interaction event option overrides (such as Shift+click multi-select), remove deleted OpenLayers interactions and controls from the map, clear all features in `ModifyInteraction` and `TranslateInteraction` `removeAllFeatures()`, and fix `createStorage` local-storage initialization, SSR safety, and corrupt-JSON handling.
- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- 57f74cd: Keep device locations on the equator or prime meridian when creating map features and computing places for list sorting.
- 06f3249: Store OpenLayers layer tags in a module-private `WeakMap` instead of mutating `__nnms3__*` properties on layer instances, replace remaining `@ts-ignore`/`@ts-expect-error` suppressions in core map interactions and vector source helpers with explicit types, and tighten `@mapsight/lib-redux` typing (`observeStateOnce`, `local-storage`, `combineSubPathReducers`, `cloneAction`, `enableAsyncDispatch`) for strict ESLint compliance.
- Updated dependencies [`3d34589`, `3cf3338`, `b29563b`, `333c2c8`, `06f3249`]:
    - `@mapsight/lib-redux@2.4.2 → 2.4.3` (patch)
    - `@mapsight/lib-ol@4.4.3 → 4.4.4` (patch)

## 14.9.0

### Minor Changes

- 0304629: Extract platform-agnostic state, hooks, filters, selectors, helpers, and controllers from `@mapsight/ui` into a new `@mapsight/ui-headless` package with zero DOM, `react-dom`, or OpenLayers runtime dependencies. `@mapsight/ui` re-exports all extracted modules for backwards compatibility.

    - `@mapsight/ui-headless`: adds headless store creation (`createHeadlessMapsightStore`), headless controllers (`createHeadlessControllers`), pure-math Web Mercator and distance helpers, feature list filtering/sorting/grouping hooks, and headless feature selection hooks. Searches are reported as tracking events (`track()`, `MapsightTrackingEvent`) to a `tracking` handler the host passes; without one nothing is tracked. The map config builder `map()` leaves out renderer settings such as pointer interactions.
    - `@mapsight/ui`: adds a `tracking` create option. It defaults to sending tracking events to Matomo as before; pass your own handler to use another tool, or `false` to track nothing. `map()` still adds the OpenLayers interactions. The time filter now keeps ongoing features when only `toDate` is set; before, it compared the end date with a number and matched nothing.
    - `@mapsight/core`: adds DOM/OpenLayers-free map state selectors (`lib/map/state-selectors`) and `HeadlessMapController` (`lib/map/headless-controller`) while keeping existing `lib/map/selectors` exports backwards-compatible. `hasGeolocationSupport` no longer reads `location` in runtimes that provide `navigator.geolocation` without a page location (for example React Native), where it now reports support instead of failing.

### Patch Changes

- 3e1f85c: Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.
- Updated dependencies [`3e1f85c`]:
    - `@mapsight/lib-ol@4.4.2 → 4.4.3` (patch)
    - `@mapsight/lib-redux@2.4.1 → 2.4.2` (patch)

## 14.8.2

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `ol-mapbox-style` `^13.8.0` → `^13.10.0` (minor)
    - `tsc-alias` `^1.9.10` → `^1.9.12` (patch)
    - `vite` `^8.3.8` → `^8.4.1` (minor)

- Updated dependencies [`3285cba`]:
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)
    - `@mapsight/lib-ol@4.4.1 → 4.4.2` (patch)
    - `@mapsight/lib-redux@2.4.0 → 2.4.1` (patch)

## 14.8.1

### Patch Changes

- 1614a12: Accept jsdom 31 as well as jsdom 30 for the optional `jsdom` peer dependency (`^30.1.3 || ^31.0.1`). jsdom 31 draws `<canvas>` through the optional `@napi-rs/canvas` package instead of `canvas`, so hosts that move to jsdom 31 and render OpenLayers maps inside it need `@napi-rs/canvas` installed.
- Updated dependencies [`ed0c2c9`]:
    - `@mapsight/lib-ol@4.4.0 → 4.4.1` (patch)

## 14.8.0

### Minor Changes

- d60a54b: Add the optional layer metadata field `dangerouslySetAttributionHtml` for attribution markup, and the selector `visibleLayerAttributionPartsSelector`, which returns `{text?, html?}` per visible layer so renderers can treat plain text and HTML deliberately. `layerAttributionsSelector` and `visibleLayerAttributionsSelector` are unchanged.
- 4826cb8: Add `getFeatureSourceLoadState` (`@mapsight/core/lib/feature-sources/load-state`) and `whenFeatureSourcesSettled` / `whenFeatureSourceSettled` (`@mapsight/core/lib/feature-sources/when-settled`) so host code can wait for the data of feature sources without watching actions. `load()` and `dispatch` behave as before.
- 2139f72: `MapboxVectorLayer` accepts an initial `styleTransforms` option that applies `setLayerProperties` transforms (in the tile-proxy format, with stricter validation) to the style document in the browser. The transform function is also exported as `applyMapboxStyleTransforms` from `@mapsight/core/ol-proxy/definitions/layer/mapboxStyleTransforms`. Layers without `styleTransforms` behave as before. A disposed `MapboxVectorLayer` now cancels its pending style load and no longer gets a source attached when that load finishes.
- 275d18e: Add supported read selectors for host applications: map view (`viewSelector`, `viewCenterSelector`, `viewZoomSelector`, `viewRotationSelector`, `viewResolutionSelector`, `viewExtentSelector`) and feature sources (`hasFeatureSourceLocalEdits`, `hasFeatureSourceFeatureId`). The exported `MapViewState` type describes what `viewSelector` returns; `MapState` itself is unchanged. `viewExtentSelector` returns the visible extent in the coordinate system of the view center, which is the user projection when one is set (for example via `useGeographic()`). The Redux architecture guide lists the supported selectors; state paths without a selector are internal.
- 6b103f6: Add `removeKey(path)`, `removeLayer(controllerName, layerId)` and `removeFeatureSource(controllerName, id)` so a host application can remove a single layer or feature source at runtime. `removeLayer` leaves the layer's feature source and all selections untouched, and releases what the layer's vector source subscribed to: it no longer fits the map or syncs features after the layer is gone (also when a layer object is replaced), while other layers on the same feature source keep working. Reducers, controllers and selectors now skip `undefined` layer and source entries, so `unset` of a layer or source no longer throws. Actions addressed to a feature source id that is not in the state are now ignored (`setData`, `setError`, `loadSuccess`, `loadFailure`, `pauseRefreshUntilNextLoad`, feature edits, `undo` and `redo`); before, `setData`, `loadSuccess`, feature edits and `undo`/`redo` threw for unknown ids, while `setError`, `loadFailure` without a request number and the pause action created a partial source. Create a source through configuration before you write to it. The map controller now removes layer groups that are empty after a layer update; a recreated group goes to the end of the group order. `bindFeatureSourceToStore` now returns a teardown function that stops the binding and cancels its queued writes, and the binding ends by itself when its target source is removed. Requires the matching `@mapsight/lib-redux` release.
- 7afdb15: Add the per-store `v15_unsetRemovesKey` future flag to `createMapsightStore` (`options.future`) and `v8_unsetRemovesKey` to `createOptions.future` of `@mapsight/ui`. With the flag enabled, `unset(path)` deletes a key from its plain object parent before JSON serialization. Array elements and a plain `set(path, undefined)` still store `undefined`. The next major enables deletion by default. Until then, use `removeKey`, `removeLayer` and `removeFeatureSource` to delete keys in both modes.

    Complete Node embed snapshots carry deletions from the server's initial state through hydration. Unmarked partial states still merge over the client base config.

- 01ebb3a: The `WMTSSource` ol-proxy definition now accepts `layer`, `style` and `requestEncoding` and builds its tile grid from a plain JSON description (`origin`/`origins`, `resolutions`, `matrixIds`, `tileSize`/`tileSizes` and optionally `extent`, `sizes`, `tileRanges`), so WMTS layers can be configured as JSON. Tile grid instances are still accepted. The description is validated before the source is created (`validateWMTSTileGridDescription` and `createWMTSTileGrid` are exported); an invalid or missing tile grid logs one error and no source is created. `tileRanges` take precedence over `extent`. The `dimensions` object is copied instead of being handed to OpenLayers, so frozen config is never mutated, and changing or removing a dimension creates a new source.

### Patch Changes

- 68b9eeb: Config validation messages now describe the most relevant branch of a failed union with its full path instead of a generic "Invalid input", and a string `options.source` on a `MapboxVectorLayer` points to `options.sourceId`. Which configs pass or fail validation is unchanged.
- d6368b3: The feature source config schema now accepts an optional initial `data` GeoJSON FeatureCollection, matching the TypeScript type, so configs with initial data no longer trigger a validation warning.
- 275d18e: Fix the map view state ignoring zero values: after rotating a map back to exactly 0 the stored `view.rotation` kept the previous angle, and zoom level 0 was never written. The map controller now writes every defined zoom, resolution and rotation. Host code that read a stale rotation or an unset zoom at level 0 now sees the actual values.
- 62cfd95: Skip empty layer definitions during dependent layer visibility updates so legacy layer unsets can coexist with the view permalink plugin.
- Updated dependencies [`f7b795f`, `6b103f6`]:
    - `@mapsight/lib-redux@2.3.0 → 2.4.0` (minor)

## 14.7.2

### Patch Changes

- 3741cca: Bump dependencies from Dependabot ([#487](https://github.com/open-mapsight/mapsight/pull/487)):

    - `@redux-devtools/extension` `^4.0.0` → `^4.0.1` (patch)
    - `vite` `^8.3.5` → `^8.3.8` (patch)

- Updated dependencies [`3fbb08f`]:
    - `@mapsight/lib-ol@4.3.4 → 4.4.0` (minor)

## 14.7.1

### Patch Changes

- 4f27c44: Avoid repeatedly comparing unchanged combined-source results after a member is replaced with equal feature data. Combined sources still retain their previous data for equal replacements and update when member contents, errors, or bindings change.
- 1960566: Remove the unused minimatch runtime dependency.

## 14.7.0

### Minor Changes

- dedaf83: Preserve unchanged loaded feature data and derived indexes when applying JSON-style configuration. Add opt-in `mergeConfig`/`mergeConfigAll` actions and use them in `resetMapsightCore`, retaining selection resets, path routing and existing deep-merge value semantics.

### Patch Changes

- 6e1979d: Index feature IDs such as constructor, toString and **proto** as ordinary own
  entries in runtime and filtered feature lookups. Preserve first-feature lookup
  semantics for duplicate IDs, including after full or compact SSR hydration.
- 8394258: Ignore obsolete feature-source load completions after URL/type replacement,
  removal, a newer request, or an intervening data edit. Clear retired lookup,
  loading, error and history metadata with the old collection so the replacement
  can load immediately, while preserving refresh configuration and manual
  completion action compatibility.
- Updated dependencies [`dedaf83`]:
    - `@mapsight/lib-redux@2.2.5 → 2.3.0` (minor)

## 14.6.8

### Patch Changes

- ab13ef7: Reuse combined feature-source results while member feature arrays are unchanged, avoiding array copies and deep observer comparisons during map interactions. Build changed combinations in a single pass.
- 2270229: Keep the filtered feature source selector's result stable while neither the source state nor its filter values change. The featuresKey fast path rebuilt the result on every call, so every `SharedReadonlyVectorFeatureSource` (and list) subscriber ran on every Redux dispatch and fingerprinted all features of its source again; with a few thousand features that cost 10–100 ms per dispatch and dropped pinch zoom on mid-range phones to ~25 fps. `SharedReadonlyVectorFeatureSource` also skips the fingerprint when only collection metadata changed and the features array is the same.
- eed3ab3: Keep integrated and external layer-switcher id arrays stable across map view updates and layer changes that leave switcher membership and order unchanged. Memoize filtering from the layers state instead of allocating arrays in input selectors, avoiding unnecessary renders in layer switchers.
- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- 2d13e3d: Validate immutable feature-source objects once and normalize only sources that need runtime fields. Adding or reconfiguring one source no longer rehashes all loaded GeoJSON or replaces unrelated source objects.
- 957ed95: Run the map's first feature hit detection while the page is idle. OpenLayers 10 benchmarks canvas reads on the first hit detection of a rendered vector layer (three 50 ms busy loops in `ExecutorGroup`), which froze the user's first hover or tap on the map for ~150 ms. Maps with feature interactions now trigger it once after a visible vector layer with features has rendered.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- 59c334d: Expose the `webfonts` CSS URL template on lazy Mapbox vector layers so hosts can route fallback fonts through their own proxy.
- Updated dependencies [`b4d67eb`]:
    - `@mapsight/lib-ol@4.3.2 → 4.3.3` (patch)

## 14.6.7

### Patch Changes

- 2f975c0: Keep library builds cached after test-only edits and reuse incremental Core/UI typechecks during local development.
- a27f576: PointInputControls confirm with Enter or Space and wait for a running pan to end, so the point lands under the crosshair. The status updates once the map stops moving and reports confirmation while the stored point is at the centre. The source projection is derived from the editor, and a `crs` is only written for non-geographic sources or to keep an existing one accurate.

    Keyboard measure and share-position drawing also wait for a running pan. Every keyboard crosshair follows view padding and only appears with the map's keyboard focus indicator (`:focus-visible`), not after a pointer click. The measure and share overlays keep their instructions to one sentence and list the keys in a collapsed “Keyboard controls” disclosure (react-aria-components `Disclosure`, styleable via `[data-expanded]`/`[data-focus-visible]`). While a keyboard tool is open, a “Skip to the map” link in its overlay and a “Back to …” link right after the map connect the two without trapping focus; both appear only on keyboard focus (`.ms3-skip-link`). Tool actions use the shared 3 px focus ring. The measure overlay shows a labelled “Distance” output above the keyboard help, live while drawing; “Done” only appears while measuring and stays `aria-disabled` (focusable, announced as unavailable) until there are two points. Native keyboard pan/zoom only read the motion preference for key events, and in-flight reduced-motion handling falls back to execution-time behaviour if OpenLayers' internal animation queue changes.

- Updated dependencies [`2f975c0`]:
    - `@mapsight/lib-js@3.0.10 → 3.0.11` (patch)
    - `@mapsight/lib-ol@4.3.1 → 4.3.2` (patch)
    - `@mapsight/lib-redux@2.2.4 → 2.2.5` (patch)

## 14.6.6

### Patch Changes

- 86c0fe8: Read feature collections without a `crs` in the vector source's configured `projection`, the projection its own writes use, and fall back to EPSG:4326 only when none is configured. Previously the configured projection was ignored when reading, so an editor with a non-geographic `projection` misplaced the features it had just written. A named `crs` still takes precedence.

## 14.6.5

### Patch Changes

- 4e0a815: Add the Mapsight brand header to the package README so it shows on the npm package page.
- 7a399a1: Bump dependencies from Dependabot ([#397](https://github.com/open-mapsight/mapsight/pull/397)):

    - `ol-mapbox-style` `^13.5.1` → `^13.8.0` (minor)
    - `tsc-alias` `^1.9.7` → `^1.9.8` (patch)

- c823f15: Respect reduced motion in core map transitions, feature fits, keyboard pan/zoom, and UI scrolling. Add opt-in PointInputControls with a focused-map keyboard path and explicit confirmation through the editor's point source.

    Preserve point source CRS and collection metadata, retain original fit destinations and exactly-once OL callbacks across motion changes, and finish concurrent/keyboard transitions without cancelling unrelated work. Allow SSR-safe address search inside host forms with `uiState.searchRenderForm: false`.

- Updated dependencies [`7a399a1`]:
    - `@mapsight/lib-ol@4.3.0 → 4.3.1` (patch)

## 14.6.4

### Patch Changes

- 79652e1: Bump dependencies from Dependabot ([#368](https://github.com/open-mapsight/mapsight/pull/368)):

    - `tsc-alias` `^1.9.5` → `^1.9.7` (patch)

- Updated dependencies [`79652e1`, `96cb6b4`]:
    - `@mapsight/lib-ol@4.2.6 → 4.3.0` (minor)

## 14.6.3

### Patch Changes

- 45aaead: Recover feature sources from malformed payloads. The xhr-json loader now rejects non-object bodies and non-array `features` with `XhrJsonPayloadError`, feature indexing skips non-object entries, and a throwing success dispatch now records a load error instead of leaving the source loading forever.
- e74d2c8: Stop `DrawInteraction` from stacking measurement listeners on every map attach and drop its debug logging, and let `TranslateInteraction` actually remove its source listeners when the source changes
- d35cc9f: Handle unavailable map targets and viewports in cursor updates and map context menus with OpenLayers 10.11.
- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `ol-mapbox-style` `^13.4.3` → `^13.5.1` (minor)
    - `tsc-alias` `^1.9.4` → `^1.9.5` (patch)
    - `vite` `^8.2.2` → `^8.3.0` (minor)

- 63cf309: Bump dependencies from Dependabot ([#363](https://github.com/open-mapsight/mapsight/pull/363)):

    - `vite` `^8.3.0` → `^8.3.3` (patch)

- c46c174: Add homepage and repository.directory metadata for npm package pages.
- 58a9796: Update the shared Redux Toolkit dependency range from ^2.11.2 to ^2.13.0.
- Updated dependencies [`86feccf`, `5dba09f`, `6e1146e`, `d35cc9f`, `7dd3752`, `c46c174`, `58a9796`]:
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)
    - `@mapsight/lib-ol@4.2.5 → 4.2.6` (patch)
    - `@mapsight/lib-redux@2.2.3 → 2.2.4` (patch)

## 14.6.2

### Patch Changes

- 65e2528: Bump dependencies from Dependabot ([#305](https://github.com/open-mapsight/mapsight/pull/305)):

    - `tsc-alias` `^1.9.3` → `^1.9.4` (patch)

- Updated dependencies [`65e2528`]:
    - `@mapsight/lib-js@3.0.8 → 3.0.9` (patch)
    - `@mapsight/lib-ol@4.2.4 → 4.2.5` (patch)
    - `@mapsight/lib-redux@2.2.2 → 2.2.3` (patch)

## 14.6.1

### Patch Changes

- 2ce2629: Add an opt-in FeatureSourceCache seam so xhr-json loads can reuse a process-memory (or later IDB) document cache keyed by URL and revision
- 0a24a14: Union compiled style `allowedProps` into the OpenLayers feature-update allowlist so host `attr()` keys restyle on poll.
- 35b1990: Skip OpenLayers feature rewrites when a poll rereads the same geometry and core style keys.
- 587c6ff: Skip GeoJSON feature rereads when a poll only changes collection metadata.
- d0e3c5c: Copy SSR-hydrated feature data onto the OpenLayers source on first subscribe so map layers paint without a later navigation.
- 6a3871f: Bump dependencies from Dependabot ([#241](https://github.com/open-mapsight/mapsight/pull/241)):

    - `ol-mapbox-style` `^13.4.2` → `^13.4.3` (patch)
    - `vite` `^8.2.1` → `^8.2.2` (patch)

- 2674b27: Bump dependencies from Dependabot ([#261](https://github.com/open-mapsight/mapsight/pull/261)):

    - `tsc-alias` `^1.9.2` → `^1.9.3` (patch)

- a717fb7: Reveal a place's owning layer on `?feature=` deep links, and add `?src=` only when that catalog source is not already implied
- Updated dependencies [`0a24a14`, `35b1990`, `2674b27`, `0968fcd`]:
    - `@mapsight/lib-ol@4.2.3 → 4.2.4` (patch)

## 14.6.0

### Minor Changes

- bd11b3b: Derive layer visibility from `visibleWhenLayerIds` after each map reduce

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.
- 08f8e3f: Add collapsible layer-switcher groups with visible/total counts and optional base-layer preview thumbnails
- Updated dependencies [`8666339`]:
    - `@mapsight/lib-js@3.0.7 → 3.0.8` (patch)
    - `@mapsight/lib-ol@4.2.2 → 4.2.3` (patch)

## 14.5.1

### Patch Changes

- 2196e08: Fix `@typescript-eslint/unbound-method` lint errors surfaced by typescript-eslint 8.65.

## 14.5.0

### Minor Changes

- 0b2f8a8: Add a lazy-loading MapboxVectorLayer ol-proxy definition for Mapbox/MapLibre style vector tile layers
- 1710d90: Restore additional pre-OSS host runtime compatibility (controller `globalState` reduce arg, layout slot wiring, presentational list toggle, style-env merge) and mark those legacy surfaces `@deprecated` for removal in the next major of each package.

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).
- Updated dependencies [`3539440`, `c58c407`, `1710d90`]:
    - `@mapsight/lib-ol@4.2.1 → 4.2.2` (patch)
    - `@mapsight/lib-js@3.0.5 → 3.0.6` (patch)

## 14.4.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/lib-js@3.0.5
    - @mapsight/lib-ol@4.2.1
    - @mapsight/lib-redux@2.2.2

## 14.4.1

### Patch Changes

- 68d687a: Stop xhr-json feature source autoload loops on HTTP errors with empty status text (for example 404 during partial deploys).

## 14.4.0

### Minor Changes

- b8b31e2: Add a WebGL vector layer proxy definition for configuring OpenLayers WebGL vector layers through Mapsight layer options.

### Patch Changes

- Updated dependencies [8cf6b58]
- Updated dependencies [9fa5b74]
    - @mapsight/lib-ol@4.2.0

## 14.3.0

### Minor Changes

- 6cd6e11: Add bounded feature source history and normalize feature source runtime indexes.

## 14.2.0

### Minor Changes

- 49da00b: Add combined feature sources that merge features from multiple member sources, and a `combinedVisibleLayers` plugin that keeps a combined source in sync with whichever member map layers are currently visible.
- 49da00b: Add Zod-based Mapsight config validation: core exports `createMapsightConfigSchema`, `validateConfig`, and per-domain schemas for map, layers, feature sources, and filters; ui validates config on startup (warn in development, optional strict mode in production).
- 49da00b: Migrate to Redux Toolkit 2, Redux 5, react-redux 9, and reselect 5; replace `createStructuredSelector` usage, prefer `@reduxjs/toolkit` exports, and update the vector-editor browser renderer to React 18 `createRoot`.
- e5c52ea: Resolve map sprite and theme icon paths from style env `imagesUrl` instead of baking `/img/` at compile time. Traffic-style sprite rules use `attr(--env-imagesUrl)` with a new `$MAPSIGHT_TRAFFIC_STYLE__SPRITE_FILE` variable; MapController gains `setDefaultStyleEnv()`; ui wires `createOptions.imagesUrl` into that default env so CMS embeds can set the icon base per deploy path without rebuilding JS.

### Patch Changes

- 1e0651c: Add default export conditions for public subpaths so browser bundlers can resolve the packed package consistently.
- 8d3ccfc: Do not immediately retry a feature source load after failure; wait for the next explicit load trigger instead.

    ***

- 49da00b: Fix feature highlight race conditions, export `FeatureInteractionNames`, add optional `compare` to `BaseController.getAndObserveUncontrolled`, and mark noisy OpenLayers feedback dispatches with `quiet()`.
- Updated internal dependencies.

## 14.1.0

### Minor Changes

- 5eede53: Prepare to move to redux toolkit, cleanup types, cleanup code

### Patch Changes

- Updated dependencies [5eede53]
    - @mapsight/lib-redux@2.1.0

## 14.0.3

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)
- Updated dependencies [744e584]
    - @mapsight/lib-redux@2.0.3
    - @mapsight/lib-js@3.0.3
    - @mapsight/lib-ol@4.0.3

## 14.0.2

### Patch Changes

- d4ec483: Full release with CI (try 2)
- Updated dependencies [d4ec483]
    - @mapsight/lib-js@3.0.2
    - @mapsight/lib-ol@4.0.2
    - @mapsight/lib-redux@2.0.2

## 14.0.1

### Patch Changes

- fdd3c3a: Full release of all packages via CI
- Updated dependencies [fdd3c3a]
    - @mapsight/lib-js@3.0.1
    - @mapsight/lib-ol@4.0.1
    - @mapsight/lib-redux@2.0.1
