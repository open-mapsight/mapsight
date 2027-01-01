# @mapsight/ui-headless

## 0.5.1

### Patch Changes

- 2f97256: Bump dependencies from Dependabot ([#651](https://github.com/open-mapsight/mapsight/pull/651)):

    - `@reduxjs/toolkit` `^2.16.0` → `^2.17.0` (minor)
    - `react-redux` `^9.3.1` → `^9.3.2` (patch)

- Updated dependencies [`2f97256`, `c15c943`]:
    - `@mapsight/core@14.13.0 → 14.13.1` (patch)
    - `@mapsight/lib-redux@2.4.3 → 2.4.4` (patch)

## 0.5.0

### Minor Changes

- 0676308: Calmer live data for feature sources with `doRefresh` and `timer`:

    - **Longer waits after errors.** After each failed refresh, a source waits twice as long as before, up to eight times the interval but at most five minutes (or one interval, if that is longer), plus a random part of up to 20 percent. It follows `Retry-After` for the status codes 429 and 503. The first success brings back the normal interval. This needs no setting. A source can therefore recover later than before, at most by five minutes and the random part unless the server asks for more. `load(…, {forceRefresh: true})` still asks at once.
    - **Changes take effect at once.** A new `timer` applies to the running wait, and a new URL no longer waits for the answer of the old one. A source that is switched off with `doRefresh: false` continues when it is switched on again, also after a long time. As before, it needs a new `load()` if something loaded it in between.
    - **Pause in hidden pages.** Set `pauseWhenHidden: true` on a source to stop refreshing in background tabs. If a refresh is due when the visitor comes back, it starts at once. Without the setting, sources keep refreshing as before.
    - **Age of the data.** Set `staleAfter` (milliseconds) on a source to show a small line on the map: "Data loaded: 14:05", and "Data may be out of date" once the last successful load is older than that. Screen readers announce only the change between the two. Replace the line with the component slot `MapOverlayDataAge`, or build your own with the hook `useDataAge()`.

    `xhrJsonRefreshing(url, timer, {pauseWhenHidden, staleAfter})` accepts the new settings. The state of a source has a new field `loadedAt`. Unlike `lastUpdate`, it does not change with edits. Development builds warn about settings that have no effect.

- 9b33f7b: The view permalink plugin can keep filters in the page address, so a shared link opens the list and the map with the same filters. Each filter is off until you name its parameter:

    - `tagFilterParameter: "tags"` for the chosen tags (`#tags=type:fast,slow`)
    - `listQueryParameter: "q"` for the search text of the list. Visitors can type personal data, which then is in the address and in shared links.
    - `timeFilterParameter: "time"` for the dates of the time filter

    Links that name unknown groups or tags still work: the plugin ignores what no feature has. A link also beats a filter that the local storage plugin restores, on hydrated pages, too.

    New for this, both opt-in:

    - `uiState.list.showActiveFilter: true` shows a line above the list while a filter is active, with a button that resets the search text, tags and dates.
    - `ShareViewButton` (`@mapsight/ui/components/map-overlay/share-view-button`) shares or copies the current address.

    For plugin authors: on hydrated pages, `context.restoredStates` holds what the local storage plugins are about to restore after the first render. On other pages, `context.filtersBeforeRestore` holds the filters of the initial state without them.

    `replaceTagFilter()` in `@mapsight/ui-headless/store/actions` sets all chosen tags and tag groups at once.

- 0ec80ef: **Security: check this if you render on the server with `renderAsync()`.** The server now loads feature details (`detailsUrl`) only from the origin of `createOptions.baseUrl`. If your details come from another origin, list it:

    ```ts
    createOptions: {
    	baseUrl: "https://www.example.org",
    	detailsUrlOrigins: ["https://data.example.org"],
    }
    ```

    Details from origins that are not listed are missing in the server's HTML, and the browser loads them after hydration. For that, the other origin needs CORS headers. The server logs the origin once. `dangerouslyAllowAnyDetailsUrlOrigin: true` allows every origin, for hosts that control the data of all feature sources.

    This also applies to headless stores without a `window`, such as in Node scripts: the state holds no details from other origins.

    The server also follows at most 5 redirects, each to an allowed origin, and stops after 1 MB or 10 seconds. Browsers work as before.

### Patch Changes

- 9b33f7b: - The search field of the list no longer clears a search text that was set before the field appeared, for example on server-rendered pages. It also no longer reports such a text to analytics as a search of the visitor.
    - A dialog that opens from a control on the map reacts to clicks.
    - The tag filter and the counts of the tag switcher no longer fail for groups and tags with names such as `constructor`.
    - The options of the list also offer to reset the filters if the chosen tags belong to another source than that of the tag switcher.
    - If the link to a place cannot be copied, the dialog says so. Before, only screen readers got the message.
- 6e1dc8f: Pages with a map download about 50 to 60 KB less JavaScript (gzipped) at the start. Dialogs, the menu of a right click or long press on the map, and the Flatpickr calendars of the time filter now load when they are needed for the first time. With `v8_nativeTimeFilter`, Flatpickr does not load at all.

    What a host may notice:

    - The first dialog, map menu and calendar appear as soon as their code has arrived, no longer in the same moment. Until then a dialog or menu is cancelled with Escape, or when the visitor goes on with something else. The time filter takes typed dates, keeps them, and says so if a date is wrong. Tests of a host have to wait for them.
    - The build has a few more files. Deploy them with the others, and keep those of the previous version for a while, because pages that are still open ask for them. If a file is missing, the map keeps working and logs one error: the browser shows its own context menu from the second try on, the time filter takes typed dates, and a dialog closes again, so that the next click can retry.
    - If your bundler config groups vendor code, as in a copied starter, add `tags: ["$initial"]` to the group that matches `react` (Vite 8.1 or newer). Otherwise `react-modal` and `react-aria` stay in the first load, and the page saves only about 15 KB. Hosts that build a single file save nothing, but keep working as before.
    - `configureReactModalAppElement()` still sets up all Mapsight dialogs, also before the first one opens, but no longer those of the host. If a host has `react-modal` dialogs of its own, it has to call `ReactModal.setAppElement()` for them itself.
    - On phones and in the full map view, the buttons for layers and search only open their dialogs, which cover the buttons there. A second click no longer closes a dialog that is still loading.

- Updated dependencies [`0676308`, `9b33f7b`]:
    - `@mapsight/core@14.12.0 → 14.13.0` (minor)

## 0.4.0

### Minor Changes

- c4dc710: Development builds now explain common config mistakes that used to end in an empty map without a message: misspelled keys and option names, layers and lists that refer to a feature source that does not exist, remote sources without a URL, values of the wrong type, unknown OpenLayers types, missing plugins, and a map center in degrees. Messages suggest the right name. What a config does has not changed, and production builds only log what they logged before.

    `validateMapsightConfig()` accepts `isPartial: true` for configs that update an existing state. `@mapsight/core/schema` exports `getConfigProblems()` and `formatConfigProblems()`.

- 3c5f9ac: Set `createOptions.future.v8_stackedFilters` to `true` and rebuild the UI styles to place filters above the list on phones. Switching between mobile and desktop preserves the mounted inputs. The 7.x default layout is unchanged.
- 25e138f: Set `createOptions.onSourceStatus` to receive `sourceError` and `sourceRecovered` notifications for remote feature sources. The callback is optional and independent of search tracking.
- e6d547b: Set `createOptions.future.v8_nativeTimeFilter` to `true` for native date fields in the browser's locale. Submitting a range includes its entire last UTC day. The 7.x default keeps Flatpickr and submits midnight for both bounds.

    In development, the time filter warns about date-times without a time zone.

### Patch Changes

- 75a6023: `projections` in the config now works. Each entry is `[code, definition]` with a proj4 string, for example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`. Before, Mapsight ignored the setting, and hosts had to call `proj4.defs()` and `register()` themselves. That still works.

    A code without a definition, such as `["EPSG:25832"]`, now logs a warning if proj4 does not know it.

- 60c30a4: The list stays on a page that exists. Before, a list built with `createFeatureListSelector()` or `usePaginatedFilteredFeatures()` was empty if a filter left fewer pages than the current one.

    If a visitor switches off the layer that fills the list, the list is now empty and shows "no list selected". Before, it kept the entries of that layer.

- 58458f1: Long feature lists respond faster. Searching and filtering no longer render rows whose own data did not change, and sorting by distance measures each feature once instead of once per comparison.
- 1278ac3: A tap on a MapLibre map in the browser now uses the `touch` selection of the layer, as on OpenLayers maps. Before, it used `mousedown`, and the tapped feature stayed highlighted. Layers without a `touch` selection still use `mousedown`.

    The default style now also colors a clicked feature if `mousedown` and `touch` select under different names.

    `bindMapRenderer()` removes the highlight of the pointer if its layer is hidden or the map is removed.

- 5b98958: Install the type packages that the published types need: `@types/geojson`, `@types/lodash`, `@types/react-modal` and `@redux-devtools/extension` (types only, nothing of it ends up in your bundle). Without them, GeoJSON types silently became `any`, and TypeScript projects that check libraries (`skipLibCheck: false`) did not compile.

    `@types/react-redux` is no longer installed, because `react-redux` 9 has its own types. If you installed `@redux-devtools/extension` only for `@mapsight/core`, you can remove it.

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`7820ec8`, `c4dc710`, `75a6023`, `60c30a4`, `24eed25`, `5b98958`, `ac8a0a3`, `53c7738`, `b52a539`, `7227671`, `2c40482`]:
    - `@mapsight/core@14.11.0 → 14.12.0` (minor)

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
