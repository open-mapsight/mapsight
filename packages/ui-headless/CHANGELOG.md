# @mapsight/ui-headless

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
