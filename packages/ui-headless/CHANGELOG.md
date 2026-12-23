# @mapsight/ui-headless

## 0.3.0

### Minor Changes

- 7774065: Show the tag filter as chips with `tagSwitcher.display: "chips"`. Each chip shows how many features are left if its tag is chosen too, and `tagIcons` adds an icon per tag. For custom controls, `useMatchingTagCounts` and `countMatchingFeaturesPerTag` return the numbers. Tags that lead to no feature are missing from the result. `MapsightIcon` draws a plain pictogram in the text colour with `inheritColor`.

## 0.2.0

### Minor Changes

- 2ce68fe: Decouple module-level SSR state for concurrent rendering across `@mapsight/core`, `@mapsight/ui-headless`, and `@mapsight/ui`. Adds isolated `FilterRegistry` scoping (`createFilterRegistry`, `runWithFilterRegistry`, `setFilterRegistryScopeResolver`) in `@mapsight/core` and per-request `MapsightRuntimeScope` isolation (`createMapsightRuntimeScope`, `runWithMapsightRuntime`, `setMapsightRuntimeScopeResolver`, `getSiteConfig`, `setSiteConfig`, `MapsightRuntimeProvider`, `useMapsightRuntime`, `useDocumentLanguage`, `useTranslate`, `useSiteConfig`) in `@mapsight/ui-headless` and `@mapsight/ui`, keeping existing APIs backwards compatible and browser/React-Native safe with zero `node:*` runtime imports. Concurrent SSR hosts invoking imperative APIs (`registerTranslations`, `translate`, `siteConfig`, `addFilterFunction`) across `await` boundaries (such as async plugin hooks) should install an `AsyncLocalStorage`-backed resolver via `setMapsightRuntimeScopeResolver` in addition to passing `runtimeScope`.
- 333c2c8: Add a store-backed feature editor with drawing, vertex editing, translation, deletion, transient previews and history. MapLibre GL JS supports mouse drags and keyboard controls. Both MapLibre targets support tapping to place geometry. Core now ignores empty history commands, clears redo after a new edit and supports replacing a collection in a single local edit.
- 333c2c8: Expose a React-free runtime and memoized feature lists. Share filtering, pagination and selection actions with React Native. Support centering and keeping features visible on resize in both MapLibre adapters.
- 333c2c8: Bind custom maps with typed camera commands, filtered feature layers, selection events and view feedback. Both map controllers now resolve dependent layers in one pass and switch exclusive base layers. Headless views respect zoom, resolution and extent limits. Feature fits support all GeoJSON geometries, and disabling list sorting preserves filtering.
- 333c2c8: Add shared MapLibre layer and camera support and an optional GL JS renderer. Use shared headless navigation defaults for camera commands, feature fits and the show-on-map action. Preserve the concrete WMS projection type so a layer with a string projection can be passed directly to the headless map builder.

### Patch Changes

- 3cf3338: Eliminate unbounded selector and path-pattern caches, optimize feature grouping and list-info checks, and avoid redundant geometry derivation (plus opt-in `shareStyles`) in cached OpenLayers style functions.
- 3817457: Fix `timeFilter` empty-range handling, query-string encoding, `TimeFilter` UI bugs, and `mapsight-host-starter` preset/mount issues:

    - `@mapsight/ui-headless`: prevent `timeFilter` from throwing `unreachable()` when `allowEmpty: true` and neither `fromDate` nor `toDate` is set (falling back to the current timestamp lower bound) and compare ISO 8601 timestamps numerically via `Date.parse()`; encode values with `encodeURIComponent()` and preserve `#hash` fragments in `query-string` helpers; add the `"to"` translation entry (`"bis"` / `"to"`).
    - `@mapsight/ui`: fix `TimeFilter` Redux selectors to read `options.fromDate`/`options.toDate` (with legacy flat fallback), sync mounted `flatpickr` selections and `minDate`/`maxDate` constraints on mount and external Redux updates, destroy `flatpickr` instances on unmount, parse/format dates consistently in UTC with zero-padded days, generate unique input IDs with `useId()`, and provide an accessible label for the end-date input.
    - `mapsight-host-starter`: bind the demo interactive features layer to the `"demo"` feature source so map markers render, and mount immediately when `document.readyState !== "loading"` in the module snippet.

- fa66ef5: Fix `useControllableState` spurious mount `onChange`, prevent SSR `renderAsync()` hangs/watcher leaks in `render-await-feature-details-loaded`, restore `local-storage` plugin state once on hydrated renders, use `e.currentTarget` for external feature detail links, and expose an accessible labeled `<select>` in `MiniLegend`.
- 44114bf: Harden URL scheme validation (`detailsUrl`, `permanentLink`, `OutboundLink`), close CodeQL prototype-pollution alert in `deepExtend`, guard SSR `window` access in `piwik`, and fix `reduceSetGroupVisible` (`[]` → `{}`) and `mapAndListVisible` selector bugs.
- 57f74cd: Keep device locations on the equator or prime meridian when creating map features and computing places for list sorting.
- 333c2c8: Add a MapLibre Native map and virtualized React Native feature list for headless stores. Allow the React 19.3.0 patch used by React Native 0.88 hosts.
- 67ca1c4: Enable strict TypeScript and strict ESLint checks in `@mapsight/ui-headless`, tightening exported feature, reducer, selector, and hook types and refactoring `usePrevious` to avoid reading refs during render.
- Updated dependencies [`2ce68fe`, `3d34589`, `3cf3338`, `333c2c8`, `57f74cd`, `06f3249`]:
    - `@mapsight/core@14.9.0 → 14.10.0` (minor)
    - `@mapsight/lib-redux@2.4.2 → 2.4.3` (patch)

## 0.1.0

### Minor Changes

- 0304629: Extract platform-agnostic state, hooks, filters, selectors, helpers, and controllers from `@mapsight/ui` into a new `@mapsight/ui-headless` package with zero DOM, `react-dom`, or OpenLayers runtime dependencies. `@mapsight/ui` re-exports all extracted modules for backwards compatibility.

    - `@mapsight/ui-headless`: adds headless store creation (`createHeadlessMapsightStore`), headless controllers (`createHeadlessControllers`), pure-math Web Mercator and distance helpers, feature list filtering/sorting/grouping hooks, and headless feature selection hooks. Searches are reported as tracking events (`track()`, `MapsightTrackingEvent`) to a `tracking` handler the host passes; without one nothing is tracked. The map config builder `map()` leaves out renderer settings such as pointer interactions.
    - `@mapsight/ui`: adds a `tracking` create option. It defaults to sending tracking events to Matomo as before; pass your own handler to use another tool, or `false` to track nothing. `map()` still adds the OpenLayers interactions. The time filter now keeps ongoing features when only `toDate` is set; before, it compared the end date with a number and matched nothing.
    - `@mapsight/core`: adds DOM/OpenLayers-free map state selectors (`lib/map/state-selectors`) and `HeadlessMapController` (`lib/map/headless-controller`) while keeping existing `lib/map/selectors` exports backwards-compatible. `hasGeolocationSupport` no longer reads `location` in runtimes that provide `navigator.geolocation` without a page location (for example React Native), where it now reports support instead of failing.

### Patch Changes

- Updated dependencies [`3e1f85c`, `0304629`]:
    - `@mapsight/core@14.8.2 → 14.9.0` (minor)
    - `@mapsight/lib-redux@2.4.1 → 2.4.2` (patch)
