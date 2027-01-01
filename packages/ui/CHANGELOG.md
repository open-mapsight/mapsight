# @mapsight/ui

## 7.23.2

### Patch Changes

- 2f97256: Bump dependencies from Dependabot ([#651](https://github.com/open-mapsight/mapsight/pull/651)):

    - `@reduxjs/toolkit` `^2.16.0` → `^2.17.0` (minor)
    - `react-redux` `^9.3.1` → `^9.3.2` (patch)

- a13e300: Bump dependencies from Dependabot ([#652](https://github.com/open-mapsight/mapsight/pull/652)):

    - `@tanstack/react-query` `^5.108.7` → `^5.108.9` (patch)

- 7734b0d: Add `THIRD_PARTY_NOTICES.md` with the license of the Lucide icons `globe.svg`, `phone.svg` and `route.svg`. If you copy these files into your own project, copy the notice as well.
- Updated dependencies [`2f97256`, `a13e300`, `c15c943`, `3526316`]:
    - `@mapsight/core@14.13.0 → 14.13.1` (patch)
    - `@mapsight/lib-redux@2.4.3 → 2.4.4` (patch)
    - `@mapsight/ui-headless@0.5.0 → 0.5.1` (patch)
    - `@mapsight/traffic-style@5.10.2 → 5.10.3` (patch)

## 7.23.1

### Patch Changes

- 8ca77a2: Feature sources with `doRefresh` and `timer` no longer refresh on a server that simulates a `window`, for example with `@mapsight/core/env/ssr-simulated-browser`. Before, each instance that `nodeEmbed` created kept requesting its data after the page was rendered, and stayed in memory until the process ended. Servers without a `window` never refreshed, and nothing changes in the browser.

    If your server keeps one instance for many pages and relies on the refreshing, switch it on again with `embed.store?.dispatch(resumeRefresh())` from `@mapsight/core/lib/feature-sources/actions`. If you call `create()` yourself on such a server, pass `true` as its last argument, `isServer`, to get the fix.

## 7.23.0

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

- 6e1dc8f: Pages with a map download about 50 to 60 KB less JavaScript (gzipped) at the start. Dialogs, the menu of a right click or long press on the map, and the Flatpickr calendars of the time filter now load when they are needed for the first time. With `v8_nativeTimeFilter`, Flatpickr does not load at all.

    What a host may notice:

    - The first dialog, map menu and calendar appear as soon as their code has arrived, no longer in the same moment. Until then a dialog or menu is cancelled with Escape, or when the visitor goes on with something else. The time filter takes typed dates, keeps them, and says so if a date is wrong. Tests of a host have to wait for them.
    - The build has a few more files. Deploy them with the others, and keep those of the previous version for a while, because pages that are still open ask for them. If a file is missing, the map keeps working and logs one error: the browser shows its own context menu from the second try on, the time filter takes typed dates, and a dialog closes again, so that the next click can retry.
    - If your bundler config groups vendor code, as in a copied starter, add `tags: ["$initial"]` to the group that matches `react` (Vite 8.1 or newer). Otherwise `react-modal` and `react-aria` stay in the first load, and the page saves only about 15 KB. Hosts that build a single file save nothing, but keep working as before.
    - `configureReactModalAppElement()` still sets up all Mapsight dialogs, also before the first one opens, but no longer those of the host. If a host has `react-modal` dialogs of its own, it has to call `ReactModal.setAppElement()` for them itself.
    - On phones and in the full map view, the buttons for layers and search only open their dialogs, which cover the buttons there. A second click no longer closes a dialog that is still loading.

- 0ec80ef: `renderAsync()` no longer waits forever for a data server that does not answer. After 60 seconds, the page renders with the data that is there, and the browser loads the rest. Set `awaitTimeoutMs` on `renderAwaitListFeatureSourcesLoaded` and `renderAwaitFeatureDetailsLoaded` in `createDefaultPlugins()` of `@mapsight/ui/plugins/server-defaults` for a shorter time, or `0` for no limit.

    - When `renderAsync()` ends, also because a plugin failed, the server aborts a running request for feature details.
    - The dehydrated state keeps `isLoading: true` for feature sources that did not finish. The browser shows them as loading and loads them, even if the list is hidden. Before, `nodeEmbed` cleared the flag.
    - Several embeds can use the same array of server plugins at the same time. Before, their renders waited for each other's data.
    - If `renderAsync()` is called again while an earlier call still waits, the earlier one stops waiting and returns the page with the data that is there.

    If you cache server-rendered fragments, clear that cache with this update. Otherwise, a page can log a hydration error once and render again in the browser.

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

- 6e1dc8f: The menu of a long press or right click works in the full map view on phones and in the full window on larger screens. The first menu there opened, but its entries and submenus did not react, and keyboard and screen reader users could not reach or close it.
- 9b33f7b: - The search field of the list no longer clears a search text that was set before the field appeared, for example on server-rendered pages. It also no longer reports such a text to analytics as a search of the visitor.
    - A dialog that opens from a control on the map reacts to clicks.
    - The tag filter and the counts of the tag switcher no longer fail for groups and tags with names such as `constructor`.
    - The options of the list also offer to reset the filters if the chosen tags belong to another source than that of the tag switcher.
    - If the link to a place cannot be copied, the dialog says so. Before, only screen readers got the message.
- 0676308: "Try again" in a list that could not be loaded now sends a new request. Before, the button had no effect. For a combined source, it loads the sources that failed. Clicking it several times does not send further requests while a source is loading.
- Updated dependencies [`0676308`, `9b33f7b`, `6e1dc8f`, `0ec80ef`]:
    - `@mapsight/core@14.12.0 → 14.13.0` (minor)
    - `@mapsight/ui-headless@0.4.0 → 0.5.0` (minor)

## 7.22.0

### Minor Changes

- 3c5f9ac: Set `createOptions.future.v8_stackedFilters` to `true` and rebuild the UI styles to place filters above the list on phones. Switching between mobile and desktop preserves the mounted inputs. The 7.x default layout is unchanged.
- 25e138f: Set `createOptions.onSourceStatus` to receive `sourceError` and `sourceRecovered` notifications for remote feature sources. The callback is optional and independent of search tracking.
- 46e9206: Set `$ms3-future-v8-independentTagCounts: true` to let `$ms3-option-showFeatureCountsInTagSwitcherEntries` control tag entry counts. By default in 7.x, `$ms3-option-showFeatureCountsInTagSwitcherGroups` still controls both levels. To keep the same counts after opting in, set both options to the same value.
- e6d547b: Set `createOptions.future.v8_nativeTimeFilter` to `true` for native date fields in the browser's locale. Submitting a range includes its entire last UTC day. The 7.x default keeps Flatpickr and submits midnight for both bounds.

    In development, the time filter warns about date-times without a time zone.

### Patch Changes

- 75a6023: `projections` in the config now works. Each entry is `[code, definition]` with a proj4 string, for example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`. Before, Mapsight ignored the setting, and hosts had to call `proj4.defs()` and `register()` themselves. That still works.

    A code without a definition, such as `["EPSG:25832"]`, now logs a warning if proj4 does not know it.

- 60c30a4: The list stays on a page that exists. Before, a list built with `createFeatureListSelector()` or `usePaginatedFilteredFeatures()` was empty if a filter left fewer pages than the current one.

    If a visitor switches off the layer that fills the list, the list is now empty and shows "no list selected". Before, it kept the entries of that layer.

- 2842584: Show the default marker in lists when the image of an icon is missing, as the map does, and name the icon once in a development warning.
- 58458f1: Long feature lists respond faster. Searching and filtering no longer render rows whose own data did not change, and sorting by distance measures each feature once instead of once per comparison.
- 5feacc1: On phones, the button that switches between list and map no longer covers the footer of the host page. It stays at the bottom of the screen while you scroll through the list and stops at the end of it.

    If your page scrolls inside a container, make the new element `.ms3-viewport-button-end` sticky (`position: sticky; bottom: 0`) and the button in it absolute.

- ffcf0a6: Keyboard focus no longer gets lost when a phone user switches between list and map. Returning to the list focuses the entry that opened the details, and opening the map with the toggle button focuses the map view.

    `data-ms3-list-nav` on list entries now holds the feature id. Hosts that render their own entries can set it too; otherwise focus returns to the first entry.

- 5b98958: Install the type packages that the published types need: `@types/geojson`, `@types/lodash`, `@types/react-modal` and `@redux-devtools/extension` (types only, nothing of it ends up in your bundle). Without them, GeoJSON types silently became `any`, and TypeScript projects that check libraries (`skipLibCheck: false`) did not compile.

    `@types/react-redux` is no longer installed, because `react-redux` 9 has its own types. If you installed `@redux-devtools/extension` only for `@mapsight/core`, you can remove it.

- 53c7738: Refreshing feature sources (`xhrJsonRefreshing`, `doRefresh` with `timer`) now fetch at the configured interval. Before, small sources fetched only every second time, larger ones often stopped after the first response, and sources whose responses took longer than the interval never showed data. **Expect at least twice as many requests as before**, and check that the configured intervals suit your server.

    A refresh waits for a running request of its source, for at most a minute.

    `<Instance>` stops the refreshing of its sources when it unmounts. New actions `suspendRefresh()` and `resumeRefresh()` do the same for stores that a host creates itself.

- 7227671: Messages in the console now point to real problems. In development, a style name that the compiled style sheet does not have gets a warning with the names it has; so far such a layer often just stayed invisible. Server rendering and a normal start no longer log errors such as "Could not initialize WithInteractions" or "mount failed, no target", and debug output such as "UPDATE MAP SIZE ON RENDER" is gone.
- 60b64d9: `createOptions.tracking: false` now turns off all Matomo events. Before, it only stopped searches: selected features, fullscreen changes and time filter use were still added to `window._paq`.
- e6c9f4d: Keep `<Instance>` and `useMapSelector`/`useMapView` working in hosts that run React Compiler over `@mapsight/ui`: plugins run again when only the children change, and a rerender picks up a new OpenLayers user projection
- 0c833bb: Stop reading refs during render. The map size now also updates after a panel's first transition, list cycling scrolls to the selected dot on mount, the sticky header follows height changes immediately, and tooltips no longer re-attach the trigger's ref on every render. List rows no longer preserve a `focus-visible` class added by the focus-visible polyfill; use the native `:focus-visible` selector.
- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`7820ec8`, `c4dc710`, `75a6023`, `60c30a4`, `24eed25`, `58458f1`, `1278ac3`, `3c5f9ac`, `5b98958`, `ac8a0a3`, `53c7738`, `b52a539`, `25e138f`, `7227671`, `e6d547b`, `15a8b01`, `2c40482`]:
    - `@mapsight/core@14.11.0 → 14.12.0` (minor)
    - `@mapsight/ui-headless@0.3.0 → 0.4.0` (minor)
    - `@mapsight/lib-ol@4.4.5 → 4.4.6` (patch)
    - `@mapsight/traffic-style@5.10.1 → 5.10.2` (patch)

## 7.21.1

### Patch Changes

- e6eed89: Show a feature linked with `?feature=` on the map when the server rendered the page for a desktop but the window is narrow. The default browser plugins now handle deep links after `views`, so they see the corrected mobile view instead of the server's guess.

## 7.21.0

### Minor Changes

- 7774065: Show the tag filter as chips with `tagSwitcher.display: "chips"`. Each chip shows how many features are left if its tag is chosen too, and `tagIcons` adds an icon per tag. For custom controls, `useMatchingTagCounts` and `countMatchingFeaturesPerTag` return the numbers. Tags that lead to no feature are missing from the result. `MapsightIcon` draws a plain pictogram in the text colour with `inheritColor`.

### Patch Changes

- Updated dependencies [`7774065`]:
    - `@mapsight/ui-headless@0.2.0 → 0.3.0` (minor)

## 7.20.2

### Patch Changes

- 99ba63d: Move focus into `PopoverDialog` and `usePopoverDialog` panels when they open, so Tab and Escape work right away
- Updated dependencies [`99ba63d`]:
    - `@mapsight/traffic-style@5.10.0 → 5.10.1` (patch)

## 7.20.1

### Patch Changes

- 03b3b0a: Bump dependencies from Dependabot ([#589](https://github.com/open-mapsight/mapsight/pull/589)):

    - `chokidar` `^6.0.0` → `^6.0.1` (patch)

- 26ff2c3: React to a selection at once and open the details panel more smoothly on slow devices.

    - Highlight the selected place first, then render and open the docked panel or the details bottom sheet. The map no longer has to redraw while the panel starts to move.
    - Move the focus into the details after their first paint, about two frames later than before. Details that replace others still take the focus at once.
    - `MapController.holdSize()` accepts the space that the map will lose as `padding`. Fits then start during the hold and aim at the space that remains.
    - `skipIfInView` takes the padding of the view into account, like the fit itself does.

- 684df07: Slide the docked panel and the details bottom sheet over the map while they open and close, so that they keep moving while the page is busy.

    - The panel looks and lasts the same as before. The CSS transition still sets its duration and easing and fires its events, so host styles keep working.
    - During the transition the panel has its full size as an inline `min-width` or `min-height`, and the container of the map its size without the panel.
    - Controls in the areas of the map overlay move along with the edge of the panel. Other content that a host places at that edge of the map moves when the transition ends.
    - A transition between sizes that are not in pixels, or in a browser without `overflow: clip` and `translate`, runs as before.

- ace76c6: Open and close the details panel without flicker or judder of the map.

    - Draw a map resize in the same frame. The map no longer shows a blank strip or an off-centre canvas for one frame while its container changes size.
    - Draw the map once instead of in every frame while the docked panel or the details bottom sheet animates. `MapController.holdSize()` keeps the map at a fixed size for the duration of such an animation.
    - Keep the map in place while the panel covers or uncovers it, instead of moving both at once. A fit or centring that the selection requests starts after a panel on the left has opened, and along with a panel at the bottom. As before, a fit skips places that are already in view.

- Updated dependencies [`957b8ee`, `03b3b0a`, `11b91f6`, `26ff2c3`, `ace76c6`]:
    - `@mapsight/core@14.10.0 → 14.11.0` (minor)
    - `@mapsight/traffic-style@5.9.0 → 5.10.0` (minor)
    - `@mapsight/lib-ol@4.4.4 → 4.4.5` (patch)

## 7.20.0

### Minor Changes

- 2ce68fe: Decouple module-level SSR state for concurrent rendering across `@mapsight/core`, `@mapsight/ui-headless`, and `@mapsight/ui`. Adds isolated `FilterRegistry` scoping (`createFilterRegistry`, `runWithFilterRegistry`, `setFilterRegistryScopeResolver`) in `@mapsight/core` and per-request `MapsightRuntimeScope` isolation (`createMapsightRuntimeScope`, `runWithMapsightRuntime`, `setMapsightRuntimeScopeResolver`, `getSiteConfig`, `setSiteConfig`, `MapsightRuntimeProvider`, `useMapsightRuntime`, `useDocumentLanguage`, `useTranslate`, `useSiteConfig`) in `@mapsight/ui-headless` and `@mapsight/ui`, keeping existing APIs backwards compatible and browser/React-Native safe with zero `node:*` runtime imports. Concurrent SSR hosts invoking imperative APIs (`registerTranslations`, `translate`, `siteConfig`, `addFilterFunction`) across `await` boundaries (such as async plugin hooks) should install an `AsyncLocalStorage`-backed resolver via `setMapsightRuntimeScopeResolver` in addition to passing `runtimeScope`.
- 57f74cd: `UserGeoLocationButton` waits for a successful request before centering, accepts zero coordinates and ignores double taps. An unanswered request can be retried after 10 seconds. A denied request no longer causes a later background update to move the map. Pass `positionOptions` to configure the browser request or `onLocate` to handle the returned longitude and latitude instead of centering.
- aa08cc1: Build custom interfaces with MapFrame, createMapPlugins and hooks for map actions, selectors, interactions, controller access, feature selection and typed feature edits. Add scoped light and dark themes. Show scrollbars only when list or detail content overflows, and wait for the initial sheet size before showing its scrollbar.

    Honor `viewToggle.show: false` for all built-in map and list view buttons, including the floating button on mobile.

### Patch Changes

- 3cf3338: Eliminate unbounded selector and path-pattern caches, optimize feature grouping and list-info checks, and avoid redundant geometry derivation (plus opt-in `shareStyles`) in cached OpenLayers style functions.
- e1bc736: Wait for queued feature-source loads before `render-await-feature-details-loaded` gives up on the selected feature. Server-rendered deep links include the feature details again.
- 3817457: Fix `timeFilter` empty-range handling, query-string encoding, `TimeFilter` UI bugs, and `mapsight-host-starter` preset/mount issues:

    - `@mapsight/ui-headless`: prevent `timeFilter` from throwing `unreachable()` when `allowEmpty: true` and neither `fromDate` nor `toDate` is set (falling back to the current timestamp lower bound) and compare ISO 8601 timestamps numerically via `Date.parse()`; encode values with `encodeURIComponent()` and preserve `#hash` fragments in `query-string` helpers; add the `"to"` translation entry (`"bis"` / `"to"`).
    - `@mapsight/ui`: fix `TimeFilter` Redux selectors to read `options.fromDate`/`options.toDate` (with legacy flat fallback), sync mounted `flatpickr` selections and `minDate`/`maxDate` constraints on mount and external Redux updates, destroy `flatpickr` instances on unmount, parse/format dates consistently in UTC with zero-padded days, generate unique input IDs with `useId()`, and provide an accessible label for the end-date input.
    - `mapsight-host-starter`: bind the demo interactive features layer to the `"demo"` feature source so map markers render, and mount immediately when `document.readyState !== "loading"` in the module snippet.

- fa66ef5: Fix `useControllableState` spurious mount `onChange`, prevent SSR `renderAsync()` hangs/watcher leaks in `render-await-feature-details-loaded`, restore `local-storage` plugin state once on hydrated renders, use `e.currentTarget` for external feature detail links, and expose an accessible labeled `<select>` in `MiniLegend`.
- 44114bf: Harden URL scheme validation (`detailsUrl`, `permanentLink`, `OutboundLink`), close CodeQL prototype-pollution alert in `deepExtend`, guard SSR `window` access in `piwik`, and fix `reduceSetGroupVisible` (`[]` → `{}`) and `mapAndListVisible` selector bugs.
- 333c2c8: Add shared MapLibre layer and camera support and an optional GL JS renderer. Use shared headless navigation defaults for camera commands, feature fits and the show-on-map action. Preserve the concrete WMS projection type so a layer with a string projection can be passed directly to the headless map builder.
- f7d2165: Enable strict TypeScript compilation for `@mapsight/ui`, tighten component prop and hook types (including nullable `html`, `geolocationStatus`, and `status` props, explicit `selectionBehavior` handling for `fullscreen` and `mapOnly` views, and typed event/reducer signatures), and include test sources in `tsconfig.json` typechecking.
- 3aacf89: Drop `focus-trap-react` in favor of React Aria `FocusScope` across `FilterToggleControl`, `LayerSwitcherOverlay`, and `AppWrapper`, fix the layer-switcher trigger toggle, add accessible dialog naming to `ShareFeatureLinkModal`, respect `prefers-reduced-motion` in `scrollToElementTop`, and replace the symbolic `"?"` text on the `PointInputControls` help button with a decorative SVG icon for WCAG 2.5.3 Label in Name compliance.
- 1dda914: Show the reason for a failed location request beside the location button, so the map controls above it stay in place. The card no longer shrinks with the host's root font size, which let its text run under the close button. `UserGeoLocationButton` now renders its button inside a `ms3-map-overlay__button-row` element.
- abb6c68: Use `lonLatToWebMercator` from `@mapsight/ui-headless/helpers/geo` instead of `proj4` in `UserGeoLocationButton`, removing `proj4` from standalone overlay bundles and keeping polar latitudes finite.
- 6cd3ca8: Closing a `Modal` or `ShareFeatureLinkModal` no longer scrolls the page: focus returns to the opener with `preventScroll`. The page jumped when the opener was close to the edge of the window, for example the legend button at the bottom of a map. Pass `preventScroll={false}` to `Modal` for the old behavior.
- cb008ef: Switch standalone `Legend`, `MiniLegend`, `InfoOverlayRight`, and `LayerSwitcherContainer` components to import map selectors and `MapState` from OpenLayers-free `@mapsight/core/lib/map/state-selectors` and `@mapsight/core/lib/map/state`.
- 7ec2352: Importing the standalone `Attribution` component no longer loads the OpenLayers projection module.
- Updated dependencies [`2ce68fe`, `3d34589`, `3cf3338`, `b29563b`, `3817457`, `fa66ef5`, `44114bf`, `333c2c8`, `57f74cd`, `c0fcb30`, `06f3249`, `67ca1c4`]:
    - `@mapsight/core@14.9.0 → 14.10.0` (minor)
    - `@mapsight/ui-headless@0.1.0 → 0.2.0` (minor)
    - `@mapsight/lib-redux@2.4.2 → 2.4.3` (patch)
    - `@mapsight/lib-ol@4.4.3 → 4.4.4` (patch)
    - `@mapsight/traffic-style@5.8.3 → 5.9.0` (minor)

## 7.19.0

### Minor Changes

- 0304629: Extract platform-agnostic state, hooks, filters, selectors, helpers, and controllers from `@mapsight/ui` into a new `@mapsight/ui-headless` package with zero DOM, `react-dom`, or OpenLayers runtime dependencies. `@mapsight/ui` re-exports all extracted modules for backwards compatibility.

    - `@mapsight/ui-headless`: adds headless store creation (`createHeadlessMapsightStore`), headless controllers (`createHeadlessControllers`), pure-math Web Mercator and distance helpers, feature list filtering/sorting/grouping hooks, and headless feature selection hooks. Searches are reported as tracking events (`track()`, `MapsightTrackingEvent`) to a `tracking` handler the host passes; without one nothing is tracked. The map config builder `map()` leaves out renderer settings such as pointer interactions.
    - `@mapsight/ui`: adds a `tracking` create option. It defaults to sending tracking events to Matomo as before; pass your own handler to use another tool, or `false` to track nothing. `map()` still adds the OpenLayers interactions. The time filter now keeps ongoing features when only `toDate` is set; before, it compared the end date with a number and matched nothing.
    - `@mapsight/core`: adds DOM/OpenLayers-free map state selectors (`lib/map/state-selectors`) and `HeadlessMapController` (`lib/map/headless-controller`) while keeping existing `lib/map/selectors` exports backwards-compatible. `hasGeolocationSupport` no longer reads `location` in runtimes that provide `navigator.geolocation` without a page location (for example React Native), where it now reports support instead of failing.

### Patch Changes

- 3e1f85c: Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.
- Updated dependencies [`3e1f85c`, `0304629`]:
    - `@mapsight/core@14.8.2 → 14.9.0` (minor)
    - `@mapsight/lib-ol@4.4.2 → 4.4.3` (patch)
    - `@mapsight/lib-redux@2.4.1 → 2.4.2` (patch)
    - `@mapsight/traffic-style@5.8.2 → 5.8.3` (patch)
    - `@mapsight/ui-headless@0.0.0 → 0.1.0` (minor)

## 7.18.0

### Minor Changes

- 55ab45c: Add `showSorting` to `FeatureListOptionsPopover` and `useListOptionsController`, for places where sorting the list has no effect, such as a filter button shown while the list is hidden behind the map. With `showSorting={false}` the popover leaves out its Sorting section and is named "Filter list". A custom sort then no longer marks the trigger as active or makes the options resettable, and Reset leaves the sorting as it is. The default keeps today's behaviour.

## 7.17.0

### Minor Changes

- ae04b41: Add `fullScreen` to `NativeDialog`: an opaque dialog from edge to edge, for example for search on phones. Its panel keeps to the visual viewport, so the on-screen keyboard and the browser's toolbars never cover it, and the page behind does not scroll. Dismissing it returns the page to where it was scrolled when it opened; closing it through `isOpen` leaves the page as it is. The layout ships in `scss/blocks/_native-dialog.scss` (included in `default.scss`). The new `useVisualViewportFit` hook is available on its own. `NativeDialog` now also has the classes `ms3-native-dialog`, `ms3-native-dialog__panel` and `ms3-native-dialog__body`; the body wraps the children.

    `useNativeDialog` no longer lets `showModal()` focus an `autofocus` element itself: it focuses that element right after `showModal()`, with `preventScroll`. In iOS Safari the dialog was drawn shifted while the on-screen keyboard came in, because WebKit scrolled the page to reveal the field.

- 7856be2: Add options to `PointInputControls`, so hosts can fit it to their map. The defaults keep today's behaviour.

    - `visibility="keyboard"` hides the controls like a skip link until the map has keyboard focus (`:focus-visible`, not a pointer click) or focus moves into them. Pointer users click the map instead.
    - `help="inline"` shows the instructions above the buttons, `help="none"` leaves them to the host; both drop the help button and dialog. The instructions stay the map's accessible description.
    - `layout="compact"` renders the buttons without the card, for small maps where the card would cover the crosshair.

    The crosshair now stays visible while focus is in the controls, and the class `ms3-map-target--point-input` is set only while the map has keyboard focus, not after a pointer click. The texts speak of the crosshair instead of the map centre (“Set point at crosshair” / “Punkt am Fadenkreuz setzen”); update host tests that match the old button label or status text.

- 7856be2: Add shared surface and button primitives, so a host restyles tool overlays, dialogs, popovers, panels, menus and tooltips through a few tokens instead of overriding each component.

    - New `Button` component (`@mapsight/ui/components/button`) with the variants `primary`, `secondary`, `quiet`, `icon` and `close`. `type` defaults to `"button"`. The close × is a mask filled with `currentColor`, so it follows the text colour, hover and forced colours.
    - New classes `.ms3-button--{primary,secondary,quiet,icon,close}` and `.ms3-surface` with `__header`, `__title`, `__close`, `__body`, `__footer`, `__menu-item`, `--tooltip`, `--modal`, plus `.ms3-surface-backdrop`, and the Sass mixins `mixins/surface`, `mixins/button` and `mixins/focus-ring`.
    - New tokens: `tokens` emits `--ms3-focus-ring-color`, `--ms3-focus-ring-width`, `--ms3-focus-ring-offset` and `--ms3-surface-shadow`. Optional overrides: `--ms3-surface-radius`, `--ms3-surface-border`, `--ms3-button-primary-background`, `--ms3-button-primary-background-hover`, `--ms3-button-primary-color`, `--ms3-control-border-color`, `--ms3-menu-item-background-hover`, `--ms3-menu-item-color-hover`, `--ms3-tooltip-color` and `--ms3-tooltip-shadow`.
    - New future flag `$ms3-future-v8-unifiedSurfaces`: the existing overlays, their close and action buttons, menu rows and tooltips take their look from the primitives. Without it the default look is unchanged. The defaults meet WCAG 2.1 AA contrast at rest and on hover, give every button a 36 px target, and draw the focus ring inside where an element sits flush with a clipping container.
    - Focus fixes without the flag: `.ms3-dialog-close-button` gets a 3 px focus ring drawn inside instead of the browser default, the feature selection info close button gets a visible focus ring, a focused `aria-disabled` tool action fades its colours instead of its opacity, so its focus ring keeps 3:1 contrast, and the existing `#005fcc` focus rings read the new `--ms3-focus-ring-*` tokens.
    - `PopoverDialog` now always has the class `ms3-popover-dialog`, next to the host's `className`.

### Patch Changes

- db1290d: Explain failed location requests. The map's location button shows a distinct error icon and the reason (for example, location access blocked) in an `AsyncStatusIndicator` card, and the existing announcement now names that reason instead of a generic failure. Sorting a list by device location shows the same reason inline. Adds styles for the `overlay` variant of `AsyncStatusIndicator`.
- Updated dependencies [`39de4ee`, `3285cba`]:
    - `@mapsight/traffic-style@5.8.1 → 5.8.2` (patch)
    - `@mapsight/core@14.8.1 → 14.8.2` (patch)
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)
    - `@mapsight/lib-ol@4.4.1 → 4.4.2` (patch)
    - `@mapsight/lib-redux@2.4.0 → 2.4.1` (patch)

## 7.16.0

### Minor Changes

- ed0c2c9: - `@mapsight/vector-style-compiler`: fix 20 inert lowercase, dead, or misspelled IDE metadata property names in `custom-css-properties.json` and generated IDE metadata; prevent properties ending in `-value` (such as `text-value`) from colliding with the internal `{value}` leaf marker during code generation; bind `state` from `props["state"]` and include `"state"` in `allowedProps` when stylesheets use pseudo-state selectors (`:selected`, `#style :selected`).
    - `@mapsight/lib-ol`: treat nested `{value: ...}` declarations under style constructors as child properties instead of primitive leaf values in `declarationToStyle`.
    - `@mapsight/traffic-style`: export `"."` and `"./default"` (with `default.d.ts`) from `package.json` for the precompiled default style function.
    - `@mapsight/ui`: export `"."` from `package.json` so `import {create} from "@mapsight/ui"` resolves; `@mapsight/ui/index` keeps working. Correct the package layout table in `README.md`.

### Patch Changes

- 1614a12: Accept jsdom 31 as well as jsdom 30 for the optional `jsdom` peer dependency (`^30.1.3 || ^31.0.1`). jsdom 31 draws `<canvas>` through the optional `@napi-rs/canvas` package instead of `canvas`, so hosts that move to jsdom 31 and render OpenLayers maps inside it need `@napi-rs/canvas` installed.
- Updated dependencies [`ed0c2c9`, `1614a12`]:
    - `@mapsight/lib-ol@4.4.0 → 4.4.1` (patch)
    - `@mapsight/traffic-style@5.8.0 → 5.8.1` (patch)
    - `@mapsight/core@14.8.0 → 14.8.1` (patch)

## 7.15.0

### Minor Changes

- b649691: Add the opt-in `uiState.list.distanceLabel` option. When `true`, `FeatureList` renders the built-in `DistanceLabel` for each standard list item, so apps that mount the default `App` can show distances to the user's geolocation without replacing the list (legacy `overrideListHtml` rows bypass the distance slot). Labels appear only once a position is known; the option never requests one. An explicit `itemDistanceLabelAs` prop, including `null`, still takes precedence.
- 338841b: Add an opt-in bottom sheet for feature details in the default app's map-only view. Set `uiState.featureSelectionInfo.mapOnlyPresentation` to `"bottomSheet"` to replace the fixed panel below the map with a resizable `BottomSheet` that has a drag handle; `bottomSheetSnaps` sets its heights as fractions of the viewport (default `[0.5, 0.8]`). The default `"panel"` keeps the current layout. The new `FeatureSelectionSheet` component is exported from `@mapsight/ui/components/feature-selection-sheet`.

## 7.14.0

### Minor Changes

- d60a54b: Add the future flag `v8_attributionText`. When enabled, `metaData.attribution` is rendered as plain text; the default still renders it as HTML. Layers can set `dangerouslySetAttributionHtml` (new helper `metaDataWithAttributionHtml`) for attribution markup, which is always rendered as HTML and takes precedence over `attribution`. Hosts that build layer metadata from text they do not control should move HTML attributions to the new field and enable the flag.
- 01ebb3a: Add `wmsCapabilitiesToLayers` (`@mapsight/ui/config/ogc/wms`) and `wmtsCapabilitiesToLayers` (`@mapsight/ui/config/ogc/wmts`). They turn a WMS or WMTS capabilities document, supplied by the host application, into plain data and ready-to-use layer definitions; text from the document is returned as data only and never written to `metaData`. The optional `queryable` field of a WMS entry is omitted when it is not known (for example for an already parsed object); parameters that the WMS source generates itself are removed from the `GetMap` URL; WMTS layers with malformed tile matrix data are left out; identifiers are compared case-sensitively.
- d6368b3: `plain()` accepts optional initial GeoJSON data, for example `plain(featureCollection)`, for host-filled feature sources. `plain()` without arguments is unchanged.
- 275d18e: Add the hooks `useMapView`, `useMapZoom`, `useLayerVisibility` and `useVisibleLayerAttributions`, importable as `@mapsight/ui/hooks/<name>`, for host interfaces built on `Instance` and `Map` that read map state without the Mapsight chrome. Each takes an optional map controller name and tolerates a controller that has no state yet.
- 7afdb15: Add the per-store `v15_unsetRemovesKey` future flag to `createMapsightStore` (`options.future`) and `v8_unsetRemovesKey` to `createOptions.future` of `@mapsight/ui`. With the flag enabled, `unset(path)` deletes a key from its plain object parent before JSON serialization. Array elements and a plain `set(path, undefined)` still store `undefined`. The next major enables deletion by default. Until then, use `removeKey`, `removeLayer` and `removeFeatureSource` to delete keys in both modes.

    Complete Node embed snapshots carry deletions from the server's initial state through hydration. Unmarked partial states still merge over the client base config.

- 4826cb8: Add the `useFeatureSourceLoadState(id, controllerName?)` hook (`@mapsight/ui/hooks/useFeatureSourceLoadState`), which returns `missing`, `idle`, `loading`, `ok` or `error` for one feature source.
- 62cfd95: Add the opt-in `@mapsight/ui/plugins/browser/view-permalink` plugin, which keeps the map view (`#map=zoom/lat/lon[/rotation]`) and the visibility of switchable layers (`layers=id,id`) in the page address so a copied link reopens the same view. Hosts add it to their plugin list; it is not part of the default browser plugins.

### Patch Changes

- fa97ce4: Bump dependencies from Dependabot ([#501](https://github.com/open-mapsight/mapsight/pull/501)):

    - `@tanstack/react-query` `^5.107.1` → `^5.108.4` (minor)
    - `focus-trap-react` `^12.0.3` → `^12.0.4` (patch)

- 6b103f6: Handle feature sources that are removed at runtime. A feature list bound to a source that is not in the state, or a combined list whose members were removed, now shows its empty state instead of loading forever (`featureSourceToView` treats a missing source and missing combined members as settled). The `combinedVisibleLayers` plugin no longer recreates a removed combined source when a layer is toggled, and synchronises again when the source is added back.
- 62cfd95: The share position link plugin no longer recentres or rezooms the map for a marker link when another plugin has fixed the initial view from the page address (new optional `initialViewFromAddress` context flag); the marker is still placed. Permalink address writes preserve the active feature selection, while explicit feature navigation and browser history traversal still apply.
- Updated dependencies [`d60a54b`, `68b9eeb`, `f7b795f`, `d6368b3`, `4826cb8`, `275d18e`, `2139f72`, `62cfd95`, `6b103f6`, `7afdb15`, `01ebb3a`]:
    - `@mapsight/core@14.7.2 → 14.8.0` (minor)
    - `@mapsight/lib-redux@2.3.0 → 2.4.0` (minor)

## 7.13.0

### Minor Changes

- e97c0f7: Browser-only hosts no longer install `jsdom` through `@mapsight/ui`; it is now an optional peer dependency. Hosts that import `@mapsight/core/env/ssr-simulated-browser` for server-side rendering must have `jsdom` in their own dependencies.

### Patch Changes

- 898baf5: Bump dependencies from Dependabot ([#486](https://github.com/open-mapsight/mapsight/pull/486)):

    - `@tanstack/react-query` `^5.105.0` → `^5.107.1` (minor)
    - `sass` `1.107.1` → `1.108.2` (minor)

- 02cbd9f: Fix the default projection of `wms()` layers. The default was misspelled (`ESPG:3857`), so OpenLayers did not recognize it and the WMS source followed the map view projection. WMS tiles are now requested in `EPSG:3857` by default. If your map view uses a different projection and you want WMS requests in that projection, pass it explicitly as the third argument of `wms()`.
- Updated dependencies [`37abb0e`, `3741cca`, `3fbb08f`, `0e943b2`, `5aeedad`, `457a760`]:
    - `@mapsight/traffic-style@5.7.0 → 5.8.0` (minor)
    - `@mapsight/core@14.7.1 → 14.7.2` (patch)
    - `@mapsight/lib-ol@4.3.4 → 4.4.0` (minor)

## 7.12.1

### Patch Changes

- 67cd997: Share the feature list's existing view observation with its rows instead of observing the same view in every row. Custom list contexts that omit the shared view keep their existing responsive behavior and server-state hydration.
- Updated dependencies [`4f27c44`, `1960566`, `e5e27f2`]:
    - `@mapsight/core@14.7.0 → 14.7.1` (patch)
    - `@mapsight/traffic-style@5.6.0 → 5.7.0` (minor)

## 7.12.0

### Minor Changes

- a648019: Add the compact `fa-restroom+fa-wheelchair` composite to the existing optional Font Awesome pictogram pack, reusing its restroom and wheelchair glyphs. Support horizontal compositions with one shared frame and full-sized glyphs across all variants. Carry independent bitmap dimensions through runtime styles, OpenLayers and proportional UI/list rendering; preserve existing square icons and compact text labels. Include the runtime dimension helper in compiler imports and IDE metadata.

    Convert computed circle radii to numbers before constructing OpenLayers selection halos. Declare traffic-style’s direct lib-js dependency used by its precompiled style.

### Patch Changes

- df7869a: Avoid rerendering unrelated standard and legacy feature-list rows when selection starts or clears with `showSelectedOnly` disabled. Preserve selected-only visibility and the existing global selection result for direct hook callers.
- Updated dependencies [`a648019`]:
    - `@mapsight/traffic-style@5.5.4 → 5.6.0` (minor)
    - `@mapsight/lib-ol@4.3.3 → 4.3.4` (patch)

## 7.11.0

### Minor Changes

- 6e1979d: Add opt-in compact feature-source indexes to nodeEmbed dehydration. The wire
  snapshot omits ids/featuresById while retaining source collections, metadata,
  selections, combined data, and edit history. Existing core normalization restores
  indexed runtime state before React hydration; full snapshots remain the default.

### Patch Changes

- dedaf83: Preserve unchanged loaded feature data and derived indexes when applying JSON-style configuration. Add opt-in `mergeConfig`/`mergeConfigAll` actions and use them in `resetMapsightCore`, retaining selection resets, path routing and existing deep-merge value semantics.
- 8394258: Avoid SSR renderAsync timeouts when a disabled/default list references an
  unconfigured feature source, or an ordinary load would skip an already-failed
  source. Continue awaiting configured first-paint data and combined members, and
  preserve explicit forced-refresh retries.
- Updated dependencies [`6e1979d`, `8394258`, `dedaf83`]:
    - `@mapsight/core@14.6.8 → 14.7.0` (minor)
    - `@mapsight/lib-redux@2.2.5 → 2.3.0` (minor)

## 7.10.1

### Patch Changes

- 6f5e113: Stop re-rendering the split base-layer switcher and all its entries on every Redux dispatch. Its state selector recomputed and returned new layer id arrays each time (map view updates while panning included); it now memoises per instance and keeps the previous result while the split is unchanged. Collapsible overlay groups are memoised and get a stable toggle handler.
- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- Updated dependencies [`ab13ef7`, `2270229`, `eed3ab3`, `374a3e4`, `2d13e3d`, `957ed95`, `b4d67eb`, `59c334d`]:
    - `@mapsight/core@14.6.7 → 14.6.8` (patch)
    - `@mapsight/lib-ol@4.3.2 → 4.3.3` (patch)

## 7.10.0

### Minor Changes

- ff3adb5: Replace the map watermark with the approved **Erstellt mit Mapsight** / **Built with Mapsight** attribution mark. `.ms3-logo` is now a link to `https://open-mapsight.org/` in the same tab, its accessible name is the visible text (`ui.map-overlay.logo.copyright`), and it shows a `:focus-visible` ring. German and English follow the UI language; other languages use the German mark. Desktop keeps 120×40 CSS px, mobile and map-only views 90×30. The mark keeps its opaque light backing and is no longer dimmed. The SVGs ship in `dist/img/mapsight-ui/` (`built-with-mapsight-{de,en}-{120x40,90x30}-light.svg`) and load through `$ms3-iconPath` without external requests. `watermark.svg` remains as a copy of the German 120×40 mark.

    The mark stays optional. Hide or restyle it with CSS on `.ms3-logo` as before, or use the new `components.MapOverlayLogo` create option (`() => null`, or your own component). The `MapOverlayBottomLeft` and `MapOverlayModal` slots are unchanged. Hosts that copy UI icons into their own icon path need the new files; replacing `watermark.svg` there no longer changes the default mark. See the [trademark policy](https://github.com/open-mapsight/mapsight/blob/main/docs/TRADEMARK.md#logos-and-visual-identity).

- a27f576: “Share place” (`SharePositionLinkButton`) now shares the map centre right away: the link is visible as soon as the tool opens and follows the map until the user clicks the map (or presses Space/Enter with keyboard drawing) to mark a place. Another click moves the marked place, and “Remove marker” returns to sharing the centre, so the separate “Share map centre” button is gone. The link has a visible label (“Link to the map centre” / “Link to the marked place”, new optional `label` on `LinkShare`), the keyboard help stays last, and marking a place no longer selects the marker, so its feature details do not open over the tool.
- 8f0f4b2: UI chrome icons can follow the host theme. Set `$ms3-future-v8-themedIcons: true` with the other `@mapsight/ui` Sass variables to paint the `mapsight-ui/*.svg` icons (map controls, list filter buttons, layer switcher checkboxes, search, close buttons, feature links, place actions, loading/error status) as CSS masks filled from `var(--ms3-icon-color, var(--ms3-theme-color-a))`, with `--ms3-icon-color-active`, `--ms3-icon-color-error` (falling back to `--ms3-theme-color-b`) and `--ms3-icon-color-muted` for states. Overriding the `--ms3-*` colours at runtime now recolours the icons, and forced-colors mode uses system colours. The default stays unchanged: without the flag the compiled CSS is identical to before.

    When you opt in: icon files from a custom `$ms3-iconPath` supply only the shape; icons must be same-origin, `data:` URIs or served with CORS headers; host overrides must set `mask-image` instead of `background-image` (several controls now draw the icon on `::before`/`::after`); and host panels that overlap Mapsight controls need `z-index: 1` or more. The red icons change from `#cc100c` to `--ms3-theme-color-b` (`#cc0000`) and the print icon from `#207ab6` to the theme blue. See [Themed chrome icons](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/README.md#themed-chrome-icons-ms3-future-v8-themedicons). The flag becomes the only behaviour in v8.

- 4803ecf: UI surfaces can follow a dark host theme. Set `$ms3-future-v8-themedSurfaces: true` with the other `@mapsight/ui` Sass variables to take the colours that were fixed to light values from the `--ms3-*` tokens: the `.ms3-wrapper` background (`--ms3-page-background-color`), the attribution box, tool overlay, mini legend, link share field, button and icon, list search input, search reset circle, disabled pagination text, marked point coordinates, map point menu border, and the translucent map controls on narrow screens (new optional `--ms3-map-control-background-color`, default `--ms3-background-color` at 90 % opacity). `.ms3-wrapper` follows the page's `color-scheme` unless the host sets the new optional `--ms3-color-scheme`, and buttons, inputs and selects without their own colour inherit the text colour instead of the browser default. The default stays unchanged: without the flag the compiled CSS is identical to before.

    When you opt in: hosts that already set `--ms3-background-color` or `--ms3-page-background-color` to a non-white value see it on these surfaces; form controls that Mapsight does not colour take the inherited text colour instead of `buttontext`/`fieldtext`; and in the default theme four near-duplicate greys change slightly (link share field `#444` on `#f5f5f5` to `#222` on `#f2f2f2`, disabled page and coordinates `#555`/`#5c5c5c` to `#636567`, search reset circle `#eee` to `#f2f2f2`). Dark themes also need a light text colour on the page, or on the wrapper and portaled surfaces, and should set `--ms3-place-actions-fg`, `--ms3-outbound-fg`, `--ms3-focus-ring-color` and `--ms3-attributions-background-color`. See [Themed surfaces and dark host themes](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/README.md#themed-surfaces-and-dark-host-themes-ms3-future-v8-themedsurfaces). The flag becomes the only behaviour in v8.

    The KERN citizen-service scenario enables both themed surfaces and themed icons, replacing its temporary dark-mode overrides with the product flags.

- 69fc674: Add opt-in skip links: with `uiState.skipLinks: true` the instance starts with “Skip to the map / list / search” links, each only when its target is present and visible, shown only on keyboard focus. They render after hydration, so server markup is unchanged. Default `false`; planned to default to `true` in v8.

### Patch Changes

- c1627bd: Keep popovers connected to their visible title when opened after an initially closed render.
  Include nested fill and stroke constructors for compiled text and regular-shape styles.
  Replace compiler source snapshots and mocked popover checks with executable behavior tests.
- 2f975c0: Keep library builds cached after test-only edits and reuse incremental Core/UI typechecks during local development.
- a27f576: PointInputControls confirm with Enter or Space and wait for a running pan to end, so the point lands under the crosshair. The status updates once the map stops moving and reports confirmation while the stored point is at the centre. The source projection is derived from the editor, and a `crs` is only written for non-geographic sources or to keep an existing one accurate.

    Keyboard measure and share-position drawing also wait for a running pan. Every keyboard crosshair follows view padding and only appears with the map's keyboard focus indicator (`:focus-visible`), not after a pointer click. The measure and share overlays keep their instructions to one sentence and list the keys in a collapsed “Keyboard controls” disclosure (react-aria-components `Disclosure`, styleable via `[data-expanded]`/`[data-focus-visible]`). While a keyboard tool is open, a “Skip to the map” link in its overlay and a “Back to …” link right after the map connect the two without trapping focus; both appear only on keyboard focus (`.ms3-skip-link`). Tool actions use the shared 3 px focus ring. The measure overlay shows a labelled “Distance” output above the keyboard help, live while drawing; “Done” only appears while measuring and stays `aria-disabled` (focusable, announced as unavailable) until there are two points. Native keyboard pan/zoom only read the motion preference for key events, and in-flight reduced-motion handling falls back to execution-time behaviour if OpenLayers' internal animation queue changes.

- Updated dependencies [`2f975c0`, `a27f576`]:
    - `@mapsight/core@14.6.6 → 14.6.7` (patch)
    - `@mapsight/lib-js@3.0.10 → 3.0.11` (patch)
    - `@mapsight/lib-ol@4.3.1 → 4.3.2` (patch)
    - `@mapsight/lib-redux@2.2.4 → 2.2.5` (patch)

## 7.9.2

### Patch Changes

- cbb3c68: Make the map's keyboard focus ring actually visible. The inset outline on `.ms3-map-target` was painted underneath OpenLayers' positioned canvas layers, so focusing the map showed no indicator. The ring is now drawn on a pseudo-element above the map layers, with a white inner ring for contrast on any tiles; `--ms3-focus-ring-color` still sets its colour and forced-colors mode keeps the outline.

## 7.9.1

### Patch Changes

- f24906e: Give the point-input keyboard-help dialog an accessible name matching its visible heading.
- 3f526a7: Formless host-form search (`uiState.searchRenderForm: false` or `renderForm={false}`) no longer starts an extra request on Enter or the search button; like form mode, it only prevents submitting the host form and leaves the search to the debounced query. Document the mode in [Search inside a host form](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/SEARCH_IN_HOST_FORMS.md).
- Updated dependencies [`86c0fe8`]:
    - `@mapsight/core@14.6.5 → 14.6.6` (patch)

## 7.9.0

### Minor Changes

- c823f15: Respect reduced motion in core map transitions, feature fits, keyboard pan/zoom, and UI scrolling. Add opt-in PointInputControls with a focused-map keyboard path and explicit confirmation through the editor's point source.

    Preserve point source CRS and collection metadata, retain original fit destinations and exactly-once OL callbacks across motion changes, and finish concurrent/keyboard transitions without cancelling unrelated work. Allow SSR-safe address search inside host forms with `uiState.searchRenderForm: false`.

- 8ce5ee0: Allow feature details to omit their landmark inside a named sheet via `landmark={false}`, remove nested banner semantics, avoid empty page headings, keep collapsed scroll regions out of the tab order, and preserve layer-switcher hover/focus contrast. Give station and date inputs accessible names and a visible keyboard focus indicator on station selection.

    Support config/target navigation timeouts in accessibility audits, correct fixed-position visibility checks, and return a nonzero exit code for incomplete runs or invalid baseline gates.

### Patch Changes

- 4e0a815: Add the Mapsight brand header to the package README so it shows on the npm package page.
- 133cf96: Bump dependencies from Dependabot ([#396](https://github.com/open-mapsight/mapsight/pull/396)):

    - `@tanstack/react-query` `^5.104.2` → `^5.104.5` (patch)

- f96b0e4: Bump dependencies from Dependabot ([#398](https://github.com/open-mapsight/mapsight/pull/398)):

    - `chokidar` `^5.0.0` → `^6.0.0` (major)

- 926e08f: Keep feature-list selection buttons from advertising inline disclosures when their action navigates to the map, including mobile round tours with `detailsInList`. Close actual inline details on scoped Escape and return focus to the row button, respecting nested dialogs and handled events.
- 017e11c: Give the list sorting select a minimum 24 px height, remove the unused hidden place-action permalink, and separate collapsible layer group labels from their counts so visible text matches accessible names.
- Updated dependencies [`4e0a815`, `7a399a1`, `f96b0e4`, `c823f15`]:
    - `@mapsight/core@14.6.4 → 14.6.5` (patch)
    - `@mapsight/lib-ol@4.3.0 → 4.3.1` (patch)
    - `@mapsight/traffic-style@5.5.3 → 5.5.4` (patch)

## 7.8.0

### Minor Changes

- 0143205: Add an opt-in renderer commit callback so asynchronous host renderers can defer afterRender plugins until React commits. Use the contract in the default browser renderer and Instance, and pin React-Redux hydration to the initial serverState snapshot.

    Keep initial UI markup deterministic across browser capabilities, dialog portals, bottom-sheet sizing, icon caches, locale defaults and serialized dates. Hosts using asynchronous custom renderers should call props.deferCommit() before scheduling React and pass its callback to AppContext.onCommit; implicit UI language now defaults to de on both server and client.

- 2081daa: Name and describe the map surface for assistive technology. `.ms3-map-target` is a region with a translated role description and an accessible name (`mapTitle` prop, default "Interaktive Karte"; hosts may also pass `aria-label` or `aria-labelledby`). With keyboard control enabled, the map references its keyboard help (`ui.map.usage.html`, now including Shift+F10) via `aria-describedby`; the help renders as a visually hidden sibling of `.ms3-map-target`. The map target gets a visible `:focus-visible` ring.
- 6dfb922: Improve accessibility of search, switchers, translations and control tooltips.

    Search now announces debounced loading, result counts and errors in a separate polite status. Pass `announceResults={false}` to `Search` when the host supplies announcements. After selecting a result, focus moves to visible details or the selected list row, falling back to the search input with a selection announcement. `onResultSelected(feature)` runs after rendering so hosts can move focus themselves. The shared `QueryInput` now exposes its input ref on initial mount.

    Base-map radio groups keep the checked radio enabled, use one Tab stop, and move focus and selection with arrow keys. Re-selecting the checked map does nothing. Radio names contain only the layer title. Collapsible group toggle names include their complete visible label and count.

    Layer and tag switchers accept `headlineAs` (default `h3`); split layer switchers also accept `groupHeadlineAs` (default `h4`). Search accepts `groupHeadlineAs` (default `h4`). Hosts can choose a suitable heading level or `div` for non-structural control labels. Existing heading defaults are retained.

    Regional locales such as `en-GB` fall back to their base language while exact host translations still take precedence. Add missing shared labels and search messages, and verify literal translation-key coverage in German and English.

    The ARIA control tooltip (opt-in via `future.v8_ariaControlTooltip`) no longer makes group containers such as the region list an extra Tab stop.

- fc68480: Make collapsed selection details inert, name the details region, and restore focus to the originating list row on close. Keep non-modal details focus trapping opt-in with `featureSelectionInfo.trapFocus` or the component prop.

    Scope tool and sheet Escape handling and respect nested dialogs and handled events. BottomSheet adds `dismissOnEscape` (default `"within"`), opt-in `initialFocus` and `restoreFocus`, translated resize and snap labels, and a heading outside the separator that names the region. Hosts should review title/handle styling and opt into focus movement after user actions.

- a02ab12: Add opt-in automatic native heading hierarchy with `future.v8_automaticHeadings`, instance-scoped
  `headings.baseLevel` and slot overrides, and public heading helpers for composed hosts. Preserve historical
  7.x heading elements without the flag. Support contextual feature-list groups via `renderGroupAs: "auto"`,
  local modal heading scopes, and page-relative non-modal panels and sheets.
- cd3cdf9: Add opt-in keyboard drawing for distance measurement and position sharing. Pass `keyboardDrawing: true` to the measure-distance and share-position-link plugins (default `false`, so existing hosts keep pointer-only drawing). While a tool is active and the map has focus, Enter or Space adds a point at the map centre (marked with a crosshair), arrow keys pan, Backspace removes the last point, and Enter finishes a measurement after two points. The tool overlays then offer "Done" (measurement) and "Share map centre" (position sharing).

    Independently of the option, the measured distance is announced, and a keyboard-opened point menu (Shift+F10) opens at the current map centre instead of the last pointer position.

### Patch Changes

- 8f88cd5: Make feature-list rows reachable by keyboard in every configuration with a single Tab stop and ArrowUp/Down and Home/End navigation, including link-only and highlight-only rows. Render semantic lists, expose selection and inline expansion states to assistive technology, and allow Enter and Space to toggle selection consistently.
- 65abc99: Label list sorting and options dialogs, provide translated semantic pagination, and announce filtering, page changes, and cycling positions accessibly. The `react-paginate` dependency is dropped.
- 743286d: Improve accessibility of map overlay controls. Region buttons expose the selected region with `aria-pressed`. The visually hidden place-actions permalink leaves the Tab order. Geolocation progress and errors and copy results (link, coordinates, failures) are announced. The Mapsight logo no longer looks interactive (no pointer cursor or hover change). The mobile view toggle is 44×44 px and overlay buttons keep a 24 px minimum width. Attribution text keeps an opaque backing and explicit text colour when hosts supply a translucent background token.
- 23fd018: Migrate the remaining UI JavaScript modules and JSX components to TypeScript, with explicit component props, refs, events, Redux state, and middleware types. Keep existing package import paths and runtime behavior, and disable JavaScript compilation in the UI TypeScript project.

## 7.7.0

### Minor Changes

- 37259f5: Make the show-on-map zoom limit configurable: `showOnMap: {maxZoom}` in the place actions config takes a zoom or a function of the feature (default 17), so hosts can fit small areas closer than points

### Patch Changes

- dd49f24: Bump dependencies from Dependabot ([#367](https://github.com/open-mapsight/mapsight/pull/367)):

    - `@tanstack/react-query` `^5.104.1` → `^5.104.2` (patch)
    - `react-aria` `^3.52.1` → `^3.53.1` (minor)
    - `react-aria-components` `^1.21.1` → `^1.22.1` (minor)

- Updated dependencies [`79652e1`, `96cb6b4`]:
    - `@mapsight/core@14.6.3 → 14.6.4` (patch)
    - `@mapsight/lib-ol@4.2.6 → 4.3.0` (minor)

## 7.6.3

### Patch Changes

- d35cc9f: Handle unavailable map targets and viewports in cursor updates and map context menus with OpenLayers 10.11.
- 5980a66: Bump dependencies from Dependabot ([#316](https://github.com/open-mapsight/mapsight/pull/316)):

    - `@tanstack/react-query` `^5.102.4` → `^5.103.2` (minor)

- d35cc9f: Bump dependencies from Dependabot ([#364](https://github.com/open-mapsight/mapsight/pull/364)):

    - `@tanstack/react-query` `^5.103.2` → `^5.104.1` (minor)

- 5dba09f: Tolerate malformed query parameters and throwing plugins. `getQueryStringParameter` now decodes with `decodeURIComponent` and returns the raw value when it is not valid percent-encoding instead of throwing `URIError`. Encoded reserved characters such as `%2F`, `%26`, and `%3D` are now decoded too (previously returned verbatim). A plugin phase that throws synchronously no longer skips later plugins or escapes `render()`; the error is logged with the plugin name and `renderAsync()` still rejects with it.
- c46c174: Add homepage and repository.directory metadata for npm package pages.
- 58a9796: Update the shared Redux Toolkit dependency range from ^2.11.2 to ^2.13.0.
- fe64ff0: Give layer switcher and filter toggle controls meaningful accessible names: split-mode switcher checkboxes now include the layer title with their state, the status icon is exposed as a labelled image, and filter toggle buttons are named after their purpose instead of a generic open/close.
- 03c85eb: Announce async loading, refreshing and empty states reliably: `AsyncStatusRegion` now keeps a persistent `role="status"` live region mounted across phases, errors are consistently exposed as assertive alerts, and `aria-busy` no longer wraps the live region. The share-link URL field also gets an accessible label.
- 72fce5c: Correct swapped English zoom button labels and German next/previous entry labels, and fix the "chosen" typo in the English share-link text.
- d45d9eb: Add keyboard and ARIA support to the measure-distance and share-position tool overlays: the overlay is a region labelled by its heading and closes on Escape, and the toggle buttons expose `aria-expanded` / `aria-controls` and get focus back when the overlay closes.
- af0c6ca: Cache layer-switcher selector factories so connect ownProps stay referentially stable
- fbbba81: Treat HTTP error responses as failures in `fetchText` / `fetchJson`, so 404 or 502 error pages no longer render as feature details. Network errors now dispatch a single failure carrying the original error.
- 8b718fc: Restore visible `:focus-visible` rings on list toggle, filter, and layer-switcher controls
- e178744: Keep the layer switcher within the modal width and wrap long layer titles
- 758699b: Memoize feature-list selectors so list UI does not re-render on unrelated store updates
- 1f37dea: Only resolve feature permalinks to `http:`, `https:`, or relative URLs. Unsafe `permanentLink` properties fall back to the location-based permalink, and unsafe `permalink` config results resolve to no permalink.
- bd95839: Respect prefers-reduced-motion for UI animations and transitions
- Updated dependencies [`45aaead`, `e74d2c8`, `d35cc9f`, `86feccf`, `5980a66`, `63cf309`, `5dba09f`, `6e1146e`, `7dd3752`, `c46c174`, `58a9796`]:
    - `@mapsight/core@14.6.2 → 14.6.3` (patch)
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)
    - `@mapsight/lib-ol@4.2.5 → 4.2.6` (patch)
    - `@mapsight/traffic-style@5.5.2 → 5.5.3` (patch)
    - `@mapsight/lib-redux@2.2.3 → 2.2.4` (patch)

## 7.6.2

### Patch Changes

- 093b3f0: Bump production dependencies from Dependabot ([#304](https://github.com/open-mapsight/mapsight/pull/304)):

    - `react-aria` `^3.52.0` → `^3.52.1` (patch)
    - `react-aria-components` `^1.21.0` → `^1.21.1` (patch)
    - `postcss` `^8.5.26` → `^8.5.28` (patch)
    - `sass` `^1.103.1` → `^1.104.0` (minor)
    - `@types/react-dom` `^19.2.5` → `~19.2.7` (patch)
    - `@playwright/test` `^1.62.1` → `^1.63.0` (minor)
    - `playwright` `^1.62.1` → `^1.63.0` (minor)

- Updated dependencies [`65e2528`]:
    - `@mapsight/core@14.6.1 → 14.6.2` (patch)
    - `@mapsight/lib-js@3.0.8 → 3.0.9` (patch)
    - `@mapsight/lib-ol@4.2.4 → 4.2.5` (patch)
    - `@mapsight/lib-redux@2.2.2 → 2.2.3` (patch)

## 7.6.1

### Patch Changes

- 4ebee20: Show the feature-list pagination control again when `paginationControl` is on, including under Vite's CJS interop for `react-paginate`

## 7.6.0

### Minor Changes

- e08f7c3: Add a map context menu that marks one shared point, copies coordinates, and opens directions

### Patch Changes

- 2ce2629: Add an opt-in FeatureSourceCache seam so xhr-json loads can reuse a process-memory (or later IDB) document cache keyed by URL and revision
- 99f002d: Bump dependencies from Dependabot ([#240](https://github.com/open-mapsight/mapsight/pull/240)):

    - `@tanstack/react-query` `^5.101.4` → `^5.102.4` (minor)
    - `svgo` `^4.0.2` → `^4.1.0` (minor)

- 2674b27: Bump dependencies from Dependabot ([#260](https://github.com/open-mapsight/mapsight/pull/260)):

    - `react-aria` `^3.51.0` → `^3.52.0` (minor)
    - `react-intersection-observer` `^11.0.0` → `^11.0.1` (patch)

- 2674b27: Bump dependencies from Dependabot ([#261](https://github.com/open-mapsight/mapsight/pull/261)):

    - `@testing-library/react` `^16.3.2` → `^16.3.3` (patch)

- d45568d: Remount feature-details metric widgets after a source XHR refresh so charts do not stay empty
- 43650f5: Apply Place and module page meta to the live document head after client route changes
- 0ac9dc5: Deprecate hint.css control tooltips behind future.v8_ariaControlTooltip
- b86fef3: Replace combined feature-source members instead of merging
- 4ffedd1: Compose Mapsight UI icons as SVG on first paint, including compact 1–2 character labels
- 696fbe4: Focus an autofocus field after opening a native dialog, instead of the first tabbable control
- 691da32: Isolate render exceptions in list, details, and overlay regions so one failing component no longer unmounts the whole UI
- 85af82f: Add CreateOptions.future flags for next-major behavior
- d04c5e0: Move generic feature permalink, geo, nearest-address, and document-adjacent helpers off place-actions and plugin folders
- 90ea3c9: Allow layer-switcher entries to render optional host content after the title
- 95b10f7: Keep list distances off the panel edge
- cd691ac: Opt into collapsed list search with future.v8_listSearchButton
- 26ea30d: Use a sliders icon for list filter and sort
- d45d5be: Keep the map slot inside its flex row in every view so a wide map-slot child cannot overflow fullscreen
- e08f7c3: Let custom navigation targets supply an origin URL for the map-point “from here” menu
- 2bbb899: Sort FeatureList group headers by a leading number so numbered sections keep a
  fixed order after distance sort
- 9ba015e: Trap keyboard focus in fullscreen and map-only chrome so host-page controls stay unreachable
- 13c7a7a: Keep react-aria overlay portals clickable while fullscreen and map-only chrome is open
- 0cdb4a1: Add a reusable hover/focus tooltip for controls
- d851d54: Add share/route/show-on-map place actions as icon-only buttons with tooltips; keep NUNAV out of the default routing list
- 85ad6ef: Add headless place actions (share, navigate, website, call) and an optional details slot for them
- e6384ba: Add a generic text-only Place Open Graph card for hosts to render with Satori
- 9602d5a: Add a generic page-meta utility and keep the selected-feature builder and OG card on their own entries
- 51c4d1b: Add a pure place page-meta builder for selected-feature title, Open Graph, and Place JSON-LD
- a717fb7: Reveal a place's owning layer on `?feature=` deep links, and add `?src=` only when that catalog source is not already implied
- fc2abea: Allow hosts to set z-index on share-position and measure-distance draw layers.
- Updated dependencies [`2ce2629`, `0a24a14`, `35b1990`, `587c6ff`, `d0e3c5c`, `99f002d`, `6a3871f`, `2674b27`, `0968fcd`, `d2e7d5f`, `4ffedd1`, `a717fb7`]:
    - `@mapsight/core@14.6.0 → 14.6.1` (patch)
    - `@mapsight/lib-ol@4.2.3 → 4.2.4` (patch)
    - `@mapsight/traffic-style@5.5.0 → 5.5.1` (patch)

## 7.5.0

### Minor Changes

- e2ce340: Add `BottomSheet` with snap points and an accessible resize separator
- b5c43bb: Emit `--ms3-*` design tokens from configured Sass variables (mixin + `$ms3-tokens-selector`), use them for easy color/size/z-index values, and add minimal scrollbar utilities
- 676a9fe: Add `FeatureListOptionsPopover` with list options controller hook, i18n labels, and structural list-options SCSS (theme chrome in 2022-03)
- 08f8e3f: Add collapsible layer-switcher groups with visible/total counts and optional base-layer preview thumbnails
- 1153f61: Add `useMapViewportSyncForBottomSheet` for map resize/recenter and selection dismiss with in-flow bottom sheets
- e2ce340: Add `useNativeDialog` and `NativeDialog` for controlled native `<dialog showModal>` drawers
- e2ce340: Add `usePopoverDialog` and `PopoverDialog` for non-modal positioned dialog popovers
- a6a21d5: Add `nodeEmbed.emitFragment` / `getDehydratedState` and fix the SSR server-handler to return an HTML embed fragment with `data-dehydrated-state`

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.
- 1153f61: Add structural BottomSheet SCSS for `ms3-bottom-sheet` layout states
- 3fb5686: Size mapOnly/fullscreen chrome with `svh` so iOS browser chrome is excluded from the viewport height
- b443c6e: Keep exactly one split-switcher base layer selected by disabling the active button
- aa41f30: Add missing German and English strings for collapsible layer-switcher groups
- 71791b4: Keep AppWrapper className when spreading attributes, show list-item details only for expandInList, and remove feature-selection close-button debug logs
- 7be56da: Keep feature-list `listInformation` HTML mounted across highlight selection changes so CMS contact pictures do not remount and flicker on hover.
- b267418: Export `registerTranslations` so hosts can merge catalogs into the shared UI dictionary
- a6a21d5: Clear in-flight loading flags on SSR dehydrate/rehydrate, and let the server feature deep-link select `?feature=` (including mapOnly on mobile).
- a6a21d5: Include list/details render-await plugins in default server plugins so `renderAsync` can delay SSR until feature data is loaded
- 3f4ba18: Add remount-safe `useOlSingleClick` option to the toggle-mobile-views plugin
- Updated dependencies [`bd11b3b`, `8666339`, `9eb9ff8`, `e99fbdb`, `08f8e3f`]:
    - `@mapsight/core@14.5.1 → 14.6.0` (minor)
    - `@mapsight/lib-js@3.0.7 → 3.0.8` (patch)
    - `@mapsight/lib-ol@4.2.2 → 4.2.3` (patch)
    - `@mapsight/traffic-style@5.4.0 → 5.5.0` (minor)

## 7.4.2

### Patch Changes

- 2196e08: Fix `@typescript-eslint/unbound-method` lint errors surfaced by typescript-eslint 8.65.
- Updated dependencies [`2196e08`]:
    - `@mapsight/core@14.5.0 → 14.5.1` (patch)

## 7.4.1

### Patch Changes

- 553337a: Fix FeatureList `itemAs` wrapper behaviour and `getPath` defaultValue so host list items (overrideListHtml) render again. Document the host contract and add regression tests.
- 8fe2421: Restore `.ms3-map-overlay-combined-buttons__button` wrappers around CombinedButtons children so host CSS can share a single 1px edge between zoom +/- (and similar stacked overlay controls).
- dcd6ae1: Remember document scroll at list-item pointerdown so mapOnly selection restores the pre-click list position.
- dcd6ae1: Restore select/deselect interaction props on FeatureListItem when `overrideListHtml` short-circuits past FeatureSelectButton, and migrate FeatureSelectButton / useSelectFeature to TypeScript.
- Updated dependencies [`553337a`]:
    - `@mapsight/lib-js@3.0.6 → 3.0.7` (patch)

## 7.4.0

### Minor Changes

- c58c407: Restore legacy embed bag helpers and host entry aliases (createEmbedBag, default plugins / hook sugar, filterFeatures, withKeyboard, global-event-hub, is-numeric) so pre-OSS CMS hosts can migrate with smaller diffs.
- 1710d90: Restore additional pre-OSS host runtime compatibility (controller `globalState` reduce arg, layout slot wiring, presentational list toggle, style-env merge) and mark those legacy surfaces `@deprecated` for removal in the next major of each package.

### Patch Changes

- 65ce23a: Isolate FeatureList selection/highlight updates so only affected list items re-render
- Updated dependencies [`d0334aa`, `3539440`, `cb180eb`, `0b2f8a8`, `c58c407`, `1710d90`]:
    - `@mapsight/traffic-style@5.3.2 → 5.4.0` (minor)
    - `@mapsight/core@14.4.2 → 14.5.0` (minor)
    - `@mapsight/lib-ol@4.2.1 → 4.2.2` (patch)
    - `@mapsight/lib-js@3.0.5 → 3.0.6` (patch)

## 7.3.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/core@14.4.2
    - @mapsight/lib-js@3.0.5
    - @mapsight/lib-ol@4.2.1
    - @mapsight/lib-redux@2.2.2
    - @mapsight/traffic-style@5.3.2

## 7.3.1

### Patch Changes

- 68d687a: Stop xhr-json feature source autoload loops on HTTP errors with empty status text (for example 404 during partial deploys).
- Updated dependencies [1631abc]
- Updated dependencies [68d687a]
    - @mapsight/traffic-style@5.3.1
    - @mapsight/core@14.4.1

## 7.3.0

### Minor Changes

- 5743b4a: Add async status components and feature list loading/error/empty states. Export `@mapsight/ui/async-status`.
- 5743b4a: Add TanStack Query adapter subpath, migrate search results and feature details loading UI to shared async status components.
- b7d0ece: Add optional geolocation distance labels for feature list items. Export `DistanceLabel`, wire via `itemDistanceLabelAs` / `distanceLabelAs` (default off), and style opted-in rows with `ms3-list__main--with-distance` in the 2022-03 theme.
- 0acda06: Add optional `listDefaultSortingByFeatureSource` UI state and `effectiveListSortingSelector` for per-feature-source default list sorting. Existing apps keep current behavior until they configure defaults; explicit user sorting still wins.
- b755930: Add optional search icon styling for `QueryInputWithLabel` via `$ms3-option-queryInputWithLabelSearchIcon` (default `false`). Styles live in the block partial and are omitted at compile time when the option is off.

### Patch Changes

- 5743b4a: Export async status components subpath and migrate count-aggregator-ui loading states to shared QueryStatusRegion and AsyncStatusRegion.
- 7d48f25: Bump dependencies from Dependabot ([#96](https://github.com/open-mapsight/mapsight/pull/96)).
- f16212e: TypeScript: migrate the feature-list-item cluster (`index`, `head`, scroll hook) and add shared list-item handler types.
- b919f0b: Skip desktop overlay dismiss handling when the layer switcher is shown in the mobile modal.
- ee1ed8c: Export the shared i18n helper entrypoint for apps.
- Updated dependencies [b8b31e2]
- Updated dependencies [8cf6b58]
- Updated dependencies [dd17aa3]
- Updated dependencies [7d48f25]
- Updated dependencies [7296703]
- Updated dependencies [9fa5b74]
- Updated dependencies [38f03ad]
    - @mapsight/core@14.4.0
    - @mapsight/lib-ol@4.2.0
    - @mapsight/traffic-style@5.3.0

## 7.2.1

### Patch Changes

- 25c5f29: Stop initializing runtime-only feature source state in UI feature source config
  helpers.

    The helpers now return only feature source configuration fields and rely on the
    core runtime state normalization introduced in
    https://github.com/open-mapsight/mapsight/commit/6cd6e11ffe73633eeb55f8e02425748baefe385d
    to populate `data`, `lastUpdate`, and `lastActionType`.

- 25c5f29: Add more flexible layer switcher presentation options.

    Layer switchers can now render base layers in their own section while keeping
    overlay layers grouped separately, with base layer entries isolated from feature
    source updates. Feature lists can also render the external layer switcher behind
    a compact filter-toggle control.

    The default layer switcher CSS stays intentionally minimal; the richer split
    layout sizing, spacing, and expanded overlay dimensions live in the existing
    `2022-03` theme.

- Updated dependencies [6cd6e11]
- Updated dependencies [77faf3d]
    - @mapsight/core@14.3.0
    - @mapsight/traffic-style@5.2.0

## 7.2.0

### Minor Changes

- 49da00b: Add combined feature sources that merge features from multiple member sources, and a `combinedVisibleLayers` plugin that keeps a combined source in sync with whichever member map layers are currently visible.
- 49da00b: Add composable runtime icons: pictogram-based templates and `mapsightIconId` parsing in traffic-style (with configurable default xsmall/small icon zoom levels), async rasterization with volatile style-cache invalidation in lib-ol and vector-style-compiler, plus `useMapsightIcon` and a runtime icon style plugin in ui.
- 49da00b: Add Zod-based Mapsight config validation: core exports `createMapsightConfigSchema`, `validateConfig`, and per-domain schemas for map, layers, feature sources, and filters; ui validates config on startup (warn in development, optional strict mode in production).
- 49da00b: Migrate to Redux Toolkit 2, Redux 5, react-redux 9, and reselect 5; replace `createStructuredSelector` usage, prefer `@reduxjs/toolkit` exports, and update the vector-editor browser renderer to React 18 `createRoot`.
- 8d3ccfc: Add `getGeoJsonFeatureSortAnchor` in lib-ol and use it for distance sorting in the feature list. TypeScriptify list components, add tag-switcher and filter toggle controls, extract `MapsightIcon`, and fix a feature-source autoload loop.

    ***

### Patch Changes

- 49da00b: Add `@mapsight/ui/embed/*` package exports for embed entry points.
- e5c52ea: Resolve map sprite and theme icon paths from style env `imagesUrl` instead of baking `/img/` at compile time. Traffic-style sprite rules use `attr(--env-imagesUrl)` with a new `$MAPSIGHT_TRAFFIC_STYLE__SPRITE_FILE` variable; MapController gains `setDefaultStyleEnv()`; ui wires `createOptions.imagesUrl` into that default env so CMS embeds can set the icon base per deploy path without rebuilding JS.
- 74568cf: Improve traffic-style icon pipeline: add Font Awesome smart-city pictograms and default ort icons, fix sprite padding and missing default build output, unify sprite/runtime icon fallback in SCSS mixins, and resolve Sass deprecation warnings.

    ***

- 1e0651c: Publish `src/scss` in the npm tarball so integrators can `@use` Mapsight UI SCSS entry points (host starters, Next/SPA shells) after `npm install`.
- Updated internal dependencies.

## 7.1.0

### Minor Changes

- 5eede53: Prepare to move to redux toolkit, cleanup types, cleanup code

### Patch Changes

- Updated dependencies [5eede53]
    - @mapsight/lib-redux@2.1.0
    - @mapsight/core@14.1.0

## 7.0.3

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)
- Updated dependencies [744e584]
    - @mapsight/lib-redux@2.0.3
    - @mapsight/lib-js@3.0.3
    - @mapsight/lib-ol@4.0.3
    - @mapsight/core@14.0.3

## 7.0.2

### Patch Changes

- d4ec483: Full release with CI (try 2)
- Updated dependencies [d4ec483]
    - @mapsight/core@14.0.2
    - @mapsight/lib-js@3.0.2
    - @mapsight/lib-ol@4.0.2
    - @mapsight/lib-redux@2.0.2

## 7.0.1

### Patch Changes

- fdd3c3a: Full release of all packages via CI
- Updated dependencies [fdd3c3a]
    - @mapsight/core@14.0.1
    - @mapsight/lib-js@3.0.1
    - @mapsight/lib-ol@4.0.1
    - @mapsight/lib-redux@2.0.1
