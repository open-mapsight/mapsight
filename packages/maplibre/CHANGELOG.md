# @mapsight/maplibre

## 0.2.2

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `maplibre-gl` `^6.22.0` → `^6.23.1` (minor)
    - `vite` `^8.4.4` → `^8.4.5` (patch)

- Updated dependencies [`2f97256`, `c15c943`]:
    - `@mapsight/core@14.13.0 → 14.13.1` (patch)
    - `@mapsight/ui-headless@0.5.0 → 0.5.1` (patch)

## 0.2.1

### Patch Changes

- Updated dependencies [`0676308`, `9b33f7b`, `6e1dc8f`, `0ec80ef`]:
    - `@mapsight/core@14.12.0 → 14.13.0` (minor)
    - `@mapsight/ui-headless@0.4.0 → 0.5.0` (minor)

## 0.2.0

### Minor Changes

- fbb0a12: Report every style property that MapLibre does not draw through `onUnsupported`, call `onUnsupportedLayer` once per layer, and log both in development if there is no callback.

### Patch Changes

- 1278ac3: A tap on a MapLibre map in the browser now uses the `touch` selection of the layer, as on OpenLayers maps. Before, it used `mousedown`, and the tapped feature stayed highlighted. Layers without a `touch` selection still use `mousedown`.

    The default style now also colors a clicked feature if `mousedown` and `touch` select under different names.

    `bindMapRenderer()` removes the highlight of the pointer if its layer is hidden or the map is removed.

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`7820ec8`, `c4dc710`, `75a6023`, `60c30a4`, `24eed25`, `58458f1`, `1278ac3`, `3c5f9ac`, `5b98958`, `ac8a0a3`, `53c7738`, `b52a539`, `25e138f`, `7227671`, `e6d547b`, `2c40482`]:
    - `@mapsight/core@14.11.0 → 14.12.0` (minor)
    - `@mapsight/ui-headless@0.3.0 → 0.4.0` (minor)

## 0.1.2

### Patch Changes

- Updated dependencies [`7774065`]:
    - `@mapsight/ui-headless@0.2.0 → 0.3.0` (minor)

## 0.1.1

### Patch Changes

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `vite` `^8.4.1` → `^8.4.4` (patch)

- Updated dependencies [`957b8ee`, `11b91f6`, `26ff2c3`, `ace76c6`]:
    - `@mapsight/core@14.10.0 → 14.11.0` (minor)

## 0.1.0

### Minor Changes

- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Add shared MapLibre layer and camera support and an optional GL JS renderer. Use shared headless navigation defaults for camera commands, feature fits and the show-on-map action. Preserve the concrete WMS projection type so a layer with a string projection can be passed directly to the headless map builder.
- 333c2c8: Compile Mapsight vector styles into standalone declarations and render them on MapLibre GL JS and MapLibre Native. The new `vectorStyle` option supports feature attributes, zoom, interaction states, grouped symbols, sprite resolution and labels.

### Patch Changes

- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- dafb930: Sync programmatic animated camera targets into Redux view state before `moveend` so rapid consecutive zoom steps and mid-fit zoom adjustments advance from the pending target instead of stale pre-animation zoom.
- 9ad9522: Keep pending bounds and feature fits when padding fills a small MapLibre viewport. Apply the fit once the map has room, unless a newer camera command has replaced it.
- Updated dependencies [`2ce68fe`, `3d34589`, `3cf3338`, `3817457`, `fa66ef5`, `44114bf`, `333c2c8`, `57f74cd`, `06f3249`, `67ca1c4`]:
    - `@mapsight/core@14.9.0 → 14.10.0` (minor)
    - `@mapsight/ui-headless@0.1.0 → 0.2.0` (minor)
