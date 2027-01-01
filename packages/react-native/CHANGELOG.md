# @mapsight/react-native

## 0.1.4

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `react-native` `^0.88.2` → `^0.89.1` (minor)
    - `test-renderer` `^1.3.3` → `^1.3.4` (patch)

- Updated dependencies [`2f97256`, `c15c943`]:
    - `@mapsight/ui-headless@0.5.0 → 0.5.1` (patch)
    - `@mapsight/maplibre@0.2.1 → 0.2.2` (patch)

## 0.1.3

### Patch Changes

- 0676308: Calmer live data for feature sources with `doRefresh` and `timer`:

    - **Longer waits after errors.** After each failed refresh, a source waits twice as long as before, up to eight times the interval but at most five minutes (or one interval, if that is longer), plus a random part of up to 20 percent. It follows `Retry-After` for the status codes 429 and 503. The first success brings back the normal interval. This needs no setting. A source can therefore recover later than before, at most by five minutes and the random part unless the server asks for more. `load(…, {forceRefresh: true})` still asks at once.
    - **Changes take effect at once.** A new `timer` applies to the running wait, and a new URL no longer waits for the answer of the old one. A source that is switched off with `doRefresh: false` continues when it is switched on again, also after a long time. As before, it needs a new `load()` if something loaded it in between.
    - **Pause in hidden pages.** Set `pauseWhenHidden: true` on a source to stop refreshing in background tabs. If a refresh is due when the visitor comes back, it starts at once. Without the setting, sources keep refreshing as before.
    - **Age of the data.** Set `staleAfter` (milliseconds) on a source to show a small line on the map: "Data loaded: 14:05", and "Data may be out of date" once the last successful load is older than that. Screen readers announce only the change between the two. Replace the line with the component slot `MapOverlayDataAge`, or build your own with the hook `useDataAge()`.

    `xhrJsonRefreshing(url, timer, {pauseWhenHidden, staleAfter})` accepts the new settings. The state of a source has a new field `loadedAt`. Unlike `lastUpdate`, it does not change with edits. Development builds warn about settings that have no effect.

- Updated dependencies [`0676308`, `9b33f7b`, `6e1dc8f`, `0ec80ef`]:
    - `@mapsight/ui-headless@0.4.0 → 0.5.0` (minor)
    - `@mapsight/maplibre@0.2.0 → 0.2.1` (patch)

## 0.1.2

### Patch Changes

- fbb0a12: Report every style property that MapLibre does not draw through `onUnsupported`, call `onUnsupportedLayer` once per layer, and log both in development if there is no callback.
- ac8a0a3: Fix React Native apps that did not start because Hermes rejects `import.meta`, which the development check of `@mapsight/core` contained.
- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`c4dc710`, `75a6023`, `60c30a4`, `58458f1`, `fbb0a12`, `1278ac3`, `3c5f9ac`, `5b98958`, `25e138f`, `e6d547b`, `2c40482`]:
    - `@mapsight/ui-headless@0.3.0 → 0.4.0` (minor)
    - `@mapsight/maplibre@0.1.2 → 0.2.0` (minor)

## 0.1.1

### Patch Changes

- Updated dependencies [`7774065`]:
    - `@mapsight/ui-headless@0.2.0 → 0.3.0` (minor)
    - `@mapsight/maplibre@0.1.1 → 0.1.2` (patch)

## 0.1.0

### Minor Changes

- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Add a MapLibre Native map and virtualized React Native feature list for headless stores. Allow the React 19.3.0 patch used by React Native 0.88 hosts.

### Patch Changes

- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- Updated dependencies [`2ce68fe`, `3cf3338`, `3817457`, `fa66ef5`, `44114bf`, `333c2c8`, `57f74cd`, `dafb930`, `9ad9522`, `67ca1c4`]:
    - `@mapsight/ui-headless@0.1.0 → 0.2.0` (minor)
    - `@mapsight/maplibre@0.0.0 → 0.1.0` (minor)
