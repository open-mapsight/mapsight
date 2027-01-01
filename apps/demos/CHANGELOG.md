# @mapsight/demos

## 0.3.4

### Patch Changes

- 983cb83: Bump dependencies from Dependabot ([#647](https://github.com/open-mapsight/mapsight/pull/647)):

    - `react-router-dom` `^7.18.7` → `^7.18.8` (patch)

- 2f97256: Bump dependencies from Dependabot ([#651](https://github.com/open-mapsight/mapsight/pull/651)):

    - `react-redux` `^9.3.1` → `^9.3.2` (patch)
    - `reselect` `^5.3.0` → `^5.4.0` (minor)

- a13e300: Bump dependencies from Dependabot ([#652](https://github.com/open-mapsight/mapsight/pull/652)):

    - `@tanstack/react-query` `^5.108.7` → `^5.108.9` (patch)

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `rimraf` `^6.1.5` → `^6.1.6` (patch)
    - `vite` `^8.4.4` → `^8.4.5` (patch)

- Updated dependencies [`2f97256`, `a13e300`, `c15c943`, `3526316`, `7734b0d`]:
    - `@mapsight/core@14.13.0 → 14.13.1` (patch)
    - `@mapsight/lib-redux@2.4.3 → 2.4.4` (patch)
    - `@mapsight/ui@7.23.1 → 7.23.2` (patch)
    - `@mapsight/count-aggregator-ui@3.5.0 → 3.5.1` (patch)
    - `@mapsight/traffic-style@5.10.2 → 5.10.3` (patch)
    - `@mapsight/count-aggregator-api@1.5.4 → 1.5.5` (patch)

## 0.3.3

### Patch Changes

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

- 6e1dc8f: Dialogs and menus stay out of the first load. The vendor group in the Vite config also matched `react-modal` and `react-aria`; with `tags: ["$initial"]` it only takes what the page needs at the start. If you copied a starter earlier, add that line, too. It needs Vite 8.1 or newer.
- Updated dependencies [`0676308`, `f955427`, `6e1dc8f`, `9b33f7b`, `0ec80ef`]:
    - `@mapsight/core@14.12.0 → 14.13.0` (minor)
    - `@mapsight/ui@7.22.0 → 7.23.0` (minor)
    - `@mapsight/count-aggregator-ui@3.4.0 → 3.5.0` (minor)

## 0.3.2

### Patch Changes

- c4dc710: Development builds now explain common config mistakes that used to end in an empty map without a message: misspelled keys and option names, layers and lists that refer to a feature source that does not exist, remote sources without a URL, values of the wrong type, unknown OpenLayers types, missing plugins, and a map center in degrees. Messages suggest the right name. What a config does has not changed, and production builds only log what they logged before.

    `validateMapsightConfig()` accepts `isPartial: true` for configs that update an existing state. `@mapsight/core/schema` exports `getConfigProblems()` and `formatConfigProblems()`.

- 0e37b19: Keep the icon of a cluster in the demo while one of its places is highlighted, and remove style properties without an effect.
- c4dc710: Show the places in the WebGL mode of the renderer comparison. The page did not register `WebGLVectorLayer`.
- Updated dependencies [`7820ec8`, `c4dc710`, `75a6023`, `cf6513d`, `60c30a4`, `24eed25`, `2842584`, `58458f1`, `5feacc1`, `ffcf0a6`, `3c5f9ac`, `5b98958`, `ac8a0a3`, `53c7738`, `b52a539`, `25e138f`, `7227671`, `46e9206`, `e6d547b`, `60b64d9`, `15a8b01`, `e6c9f4d`, `0c833bb`, `2c40482`]:
    - `@mapsight/core@14.11.0 → 14.12.0` (minor)
    - `@mapsight/ui@7.21.1 → 7.22.0` (minor)
    - `@mapsight/count-aggregator-ui@3.3.2 → 3.4.0` (minor)
    - `@mapsight/lib-ol@4.4.5 → 4.4.6` (patch)
    - `@mapsight/traffic-style@5.10.1 → 5.10.2` (patch)

## 0.3.1

### Patch Changes

- 03b3b0a: Bump dependencies from Dependabot ([#589](https://github.com/open-mapsight/mapsight/pull/589)):

    - `fflate` `^0.8.3` → `^0.8.4` (patch)

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `rimraf` `^6.1.4` → `^6.1.5` (patch)
    - `vite` `^8.4.1` → `^8.4.4` (patch)

- Updated dependencies [`957b8ee`, `03b3b0a`, `11b91f6`, `26ff2c3`, `684df07`, `ace76c6`]:
    - `@mapsight/core@14.10.0 → 14.11.0` (minor)
    - `@mapsight/traffic-style@5.9.0 → 5.10.0` (minor)
    - `@mapsight/ui@7.20.0 → 7.20.1` (patch)
    - `@mapsight/count-aggregator-api@1.5.3 → 1.5.4` (patch)
    - `@mapsight/lib-ol@4.4.4 → 4.4.5` (patch)

## 0.3.0

### Minor Changes

- d89549c: Add a searchable gallery of 120 runnable Mapsight examples with live previews, source inspection, and downloadable project scaffolds.

### Patch Changes

- 5000d15: Fix the Vite vendor chunk regex (`/node_modules\/(react|redux|reselect)/`) so React, Redux, and Reselect are grouped into the dedicated `react-redux` chunk as intended. Also tighten Turborepo build input exclusions across emitting packages to omit test/fixture files and include `packages/ui-headless/*` in starter CI path classification.
- Updated dependencies [`2ce68fe`, `3d34589`, `0867b4a`, `3cf3338`, `e1bc736`, `b29563b`, `3817457`, `fa66ef5`, `44114bf`, `333c2c8`, `57f74cd`, `aa08cc1`, `c0fcb30`, `06f3249`, `f7d2165`, `3aacf89`, `1dda914`, `abb6c68`, `6cd3ca8`, `cb008ef`, `7ec2352`]:
    - `@mapsight/core@14.9.0 → 14.10.0` (minor)
    - `@mapsight/ui@7.19.0 → 7.20.0` (minor)
    - `@mapsight/lib-redux@2.4.2 → 2.4.3` (patch)
    - `@mapsight/count-aggregator-api@1.5.2 → 1.5.3` (patch)
    - `@mapsight/count-aggregator-ui@3.3.1 → 3.3.2` (patch)
    - `@mapsight/lib-ol@4.4.3 → 4.4.4` (patch)
    - `@mapsight/traffic-style@5.8.3 → 5.9.0` (minor)

## 0.2.3

### Patch Changes

- 7856be2: Add a surfaces page with the shared buttons, surface primitives and dialogs, and switch the point input options (`visibility`, `help`, `layout`) on the point input page through the query string.
- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `vite` `^8.3.8` → `^8.4.1` (minor)

- Updated dependencies [`39de4ee`, `3285cba`, `db1290d`, `ae04b41`, `7856be2`]:
    - `@mapsight/count-aggregator-ui@3.3.0 → 3.3.1` (patch)
    - `@mapsight/traffic-style@5.8.1 → 5.8.2` (patch)
    - `@mapsight/core@14.8.1 → 14.8.2` (patch)
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)
    - `@mapsight/lib-ol@4.4.1 → 4.4.2` (patch)
    - `@mapsight/lib-redux@2.4.0 → 2.4.1` (patch)
    - `@mapsight/ui@7.16.0 → 7.17.0` (minor)

## 0.2.2

### Patch Changes

- ac8c29c: Bump dependencies from Dependabot ([#496](https://github.com/open-mapsight/mapsight/pull/496)):

    - `react-router-dom` `^7.18.5` → `^7.18.7` (patch)

- f7b795f: Bump dependencies from Dependabot ([#499](https://github.com/open-mapsight/mapsight/pull/499)):

    - `terser` `^5.51.2` → `^5.51.4` (patch)

- fa97ce4: Bump dependencies from Dependabot ([#501](https://github.com/open-mapsight/mapsight/pull/501)):

    - `@tanstack/react-query` `^5.107.1` → `^5.108.4` (minor)

- Updated dependencies [`d60a54b`, `68b9eeb`, `db5e0c1`, `f7b795f`, `fa97ce4`, `d6368b3`, `4826cb8`, `275d18e`, `2139f72`, `01ebb3a`, `62cfd95`, `6b103f6`, `7afdb15`]:
    - `@mapsight/core@14.7.2 → 14.8.0` (minor)
    - `@mapsight/ui@7.13.0 → 7.14.0` (minor)
    - `@mapsight/count-aggregator-ui@3.2.2 → 3.3.0` (minor)
    - `@mapsight/lib-redux@2.3.0 → 2.4.0` (minor)

## 0.2.1

### Patch Changes

- b74b9b7: Bump dependencies from Dependabot ([#461](https://github.com/open-mapsight/mapsight/pull/461)):

    - `@tailwindcss/vite` `^4.3.3` → `^4.3.4` (patch)

- 37abb0e: Bump dependencies from Dependabot ([#464](https://github.com/open-mapsight/mapsight/pull/464)):

    - `rimraf` `^6.1.3` → `^6.1.4` (patch)

- 93f193b: Bump dependencies from Dependabot ([#485](https://github.com/open-mapsight/mapsight/pull/485)):

    - `@tailwindcss/vite` `^4.3.4` → `^4.3.5` (patch)

- 898baf5: Bump dependencies from Dependabot ([#486](https://github.com/open-mapsight/mapsight/pull/486)):

    - `@tanstack/react-query` `^5.105.0` → `^5.107.1` (minor)

- 3741cca: Bump dependencies from Dependabot ([#487](https://github.com/open-mapsight/mapsight/pull/487)):

    - `vite` `^8.3.5` → `^8.3.8` (patch)

- Updated dependencies [`b74b9b7`, `37abb0e`, `93f193b`, `898baf5`, `3741cca`, `3fbb08f`, `0e943b2`, `5aeedad`, `e97c0f7`, `457a760`, `02cbd9f`]:
    - `@mapsight/count-aggregator-ui@3.2.1 → 3.2.2` (patch)
    - `@mapsight/count-aggregator-api@1.5.1 → 1.5.2` (patch)
    - `@mapsight/traffic-style@5.7.0 → 5.8.0` (minor)
    - `@mapsight/ui@7.12.1 → 7.13.0` (minor)
    - `@mapsight/core@14.7.1 → 14.7.2` (patch)
    - `@mapsight/lib-ol@4.3.4 → 4.4.0` (minor)

## 0.2.0

### Minor Changes

- 466fb6c: Rename the developer harness to `apps/demos` / `@mapsight/demos`, with the visible title “Developer demos”. Update workspace commands, CI, preview analysis and documentation to use the new name. The brand shell’s Mapsight marks, fonts and tokens, the KERN citizen-service scenario and the operator's imprint and privacy pages are removed; the curated, branded showcase is now built separately from the published packages and served at showcase.open-mapsight.org. Latest `main` is published at preview.open-mapsight.org, and the footer links to the project website's legal notice and privacy policy. Technical demos, the icon editor, the count aggregator, the fictional demo fixtures and the static search hygiene are unchanged.

### Patch Changes

- Updated dependencies [`4f27c44`, `1960566`, `67cd997`, `e5e27f2`]:
    - `@mapsight/core@14.7.0 → 14.7.1` (patch)
    - `@mapsight/ui@7.12.0 → 7.12.1` (patch)
    - `@mapsight/traffic-style@5.6.0 → 5.7.0` (minor)

## 0.1.11

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- Updated dependencies [`ab13ef7`, `2270229`, `6f5e113`, `eed3ab3`, `374a3e4`, `2d13e3d`, `957ed95`, `b4d67eb`, `59c334d`]:
    - `@mapsight/core@14.6.7 → 14.6.8` (patch)
    - `@mapsight/ui@7.10.0 → 7.10.1` (patch)
    - `@mapsight/count-aggregator-api@1.5.0 → 1.5.1` (patch)
    - `@mapsight/count-aggregator-ui@3.2.0 → 3.2.1` (patch)
    - `@mapsight/lib-ol@4.3.2 → 4.3.3` (patch)

## 0.1.10

### Patch Changes

- d12ea02: Build the showcase with the Oxc minifier and run accessibility audit targets in parallel while preserving the full baseline checks. Generate vector styles before standalone lint and typecheck tasks.
- 1ff68dd: Apply the Mapsight brand shell to showcase navigation, footer and landing/legal
  pages while preserving product UI styling and keeping the frame theme separate.
- e3dc402: Add a standalone fictional citizen-service scenario using KERN CSS, scoped Mapsight theming and static fixtures. Remove production-specific demo data and disable unavailable static-host place search.
- a27f576: Add a keyboard point input demo at `/ui/point-input`, with its stored GeoJSON shown below the map and an accessibility-gate scenario that pans and confirms with Enter.
- 4803ecf: UI surfaces can follow a dark host theme. Set `$ms3-future-v8-themedSurfaces: true` with the other `@mapsight/ui` Sass variables to take the colours that were fixed to light values from the `--ms3-*` tokens: the `.ms3-wrapper` background (`--ms3-page-background-color`), the attribution box, tool overlay, mini legend, link share field, button and icon, list search input, search reset circle, disabled pagination text, marked point coordinates, map point menu border, and the translucent map controls on narrow screens (new optional `--ms3-map-control-background-color`, default `--ms3-background-color` at 90 % opacity). `.ms3-wrapper` follows the page's `color-scheme` unless the host sets the new optional `--ms3-color-scheme`, and buttons, inputs and selects without their own colour inherit the text colour instead of the browser default. The default stays unchanged: without the flag the compiled CSS is identical to before.

    When you opt in: hosts that already set `--ms3-background-color` or `--ms3-page-background-color` to a non-white value see it on these surfaces; form controls that Mapsight does not colour take the inherited text colour instead of `buttontext`/`fieldtext`; and in the default theme four near-duplicate greys change slightly (link share field `#444` on `#f5f5f5` to `#222` on `#f2f2f2`, disabled page and coordinates `#555`/`#5c5c5c` to `#636567`, search reset circle `#eee` to `#f2f2f2`). Dark themes also need a light text colour on the page, or on the wrapper and portaled surfaces, and should set `--ms3-place-actions-fg`, `--ms3-outbound-fg`, `--ms3-focus-ring-color` and `--ms3-attributions-background-color`. See [Themed surfaces and dark host themes](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/README.md#themed-surfaces-and-dark-host-themes-ms3-future-v8-themedsurfaces). The flag becomes the only behaviour in v8.

    The KERN citizen-service scenario enables both themed surfaces and themed icons, replacing its temporary dark-mode overrides with the product flags.

- Updated dependencies [`c1627bd`, `ff3adb5`, `2f975c0`, `a27f576`, `8f0f4b2`, `4803ecf`, `69fc674`]:
    - `@mapsight/ui@7.9.2 → 7.10.0` (minor)
    - `@mapsight/core@14.6.6 → 14.6.7` (patch)
    - `@mapsight/lib-js@3.0.10 → 3.0.11` (patch)
    - `@mapsight/lib-ol@4.3.1 → 4.3.2` (patch)
    - `@mapsight/lib-redux@2.2.4 → 2.2.5` (patch)

## 0.1.9

### Patch Changes

- 133cf96: Bump dependencies from Dependabot ([#396](https://github.com/open-mapsight/mapsight/pull/396)):

    - `@tanstack/react-query` `^5.104.2` → `^5.104.5` (patch)

- 73abd42: Serve deployed basemap tiles through the same-origin tile proxy. Main and PR preview builds set `VITE_SHOWCASE_OSM_TILE_URL` to `/tiles/osm/{z}/{x}/{y}.png`, so visitors' browsers no longer request tiles from tile.openstreetmap.org. Local development keeps direct OSM tiles.
- Updated dependencies [`4e0a815`, `3ea8162`, `133cf96`, `7a399a1`, `f96b0e4`, `c823f15`, `926e08f`, `017e11c`, `8ce5ee0`]:
    - `@mapsight/core@14.6.4 → 14.6.5` (patch)
    - `@mapsight/ui@7.8.0 → 7.9.0` (minor)
    - `@mapsight/count-aggregator-ui@3.1.4 → 3.2.0` (minor)
    - `@mapsight/lib-ol@4.3.0 → 4.3.1` (patch)
    - `@mapsight/traffic-style@5.5.3 → 5.5.4` (patch)

## 0.1.8

### Patch Changes

- 1ea59f1: Guide PR reviewers to affected showcase screens with suggested checks and main comparisons after successful preview deployments. Infer workspace source mappings and validate declarative review guides and generated dependencies in CI.
- 7a2598e: Support static showcase hosting with a browser mock API for count queries and CSV exports, and publish automatic pull-request previews.
- Updated dependencies [`0143205`, `8f88cd5`, `65abc99`, `2081daa`, `743286d`, `6dfb922`, `fc68480`, `a02ab12`, `cd3cdf9`, `23fd018`]:
    - `@mapsight/ui@7.7.0 → 7.8.0` (minor)

## 0.1.7

### Patch Changes

- dd49f24: Bump dependencies from Dependabot ([#367](https://github.com/open-mapsight/mapsight/pull/367)):

    - `@tanstack/react-query` `^5.104.1` → `^5.104.2` (patch)

- Updated dependencies [`dd49f24`, `79652e1`, `96cb6b4`, `37259f5`]:
    - `@mapsight/count-aggregator-ui@3.1.3 → 3.1.4` (patch)
    - `@mapsight/ui@7.6.3 → 7.7.0` (minor)
    - `@mapsight/core@14.6.3 → 14.6.4` (patch)
    - `@mapsight/lib-ol@4.2.6 → 4.3.0` (minor)

## 0.1.6

### Patch Changes

- 8c0076f: Bump dependencies from Dependabot ([#311](https://github.com/open-mapsight/mapsight/pull/311)):

    - `react-router-dom` `^7.18.3` → `^7.18.4` (patch)

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `vite` `^8.2.2` → `^8.3.0` (minor)

- 5980a66: Bump dependencies from Dependabot ([#316](https://github.com/open-mapsight/mapsight/pull/316)):

    - `@tanstack/react-query` `^5.102.4` → `^5.103.2` (minor)

- 63cf309: Bump dependencies from Dependabot ([#363](https://github.com/open-mapsight/mapsight/pull/363)):

    - `vite` `^8.3.0` → `^8.3.3` (patch)

- d35cc9f: Bump dependencies from Dependabot ([#364](https://github.com/open-mapsight/mapsight/pull/364)):

    - `@tanstack/react-query` `^5.103.2` → `^5.104.1` (minor)

- Updated dependencies [`45aaead`, `e74d2c8`, `d35cc9f`, `a65a96e`, `43ce343`, `86feccf`, `5980a66`, `63cf309`, `5dba09f`, `6e1146e`, `7dd3752`, `c46c174`, `58a9796`, `fe64ff0`, `03c85eb`, `72fce5c`, `d45d9eb`, `af0c6ca`, `fbbba81`, `8b718fc`, `e178744`, `758699b`, `1f37dea`, `bd95839`]:
    - `@mapsight/core@14.6.2 → 14.6.3` (patch)
    - `@mapsight/ui@7.6.2 → 7.6.3` (patch)
    - `@mapsight/count-aggregator-ui@3.1.2 → 3.1.3` (patch)
    - `@mapsight/count-aggregator-api@1.4.0 → 1.5.0` (minor)
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)
    - `@mapsight/lib-ol@4.2.5 → 4.2.6` (patch)
    - `@mapsight/traffic-style@5.5.2 → 5.5.3` (patch)
    - `@mapsight/lib-redux@2.2.3 → 2.2.4` (patch)

## 0.1.5

### Patch Changes

- 99f002d: Bump dependencies from Dependabot ([#240](https://github.com/open-mapsight/mapsight/pull/240)):

    - `@tanstack/react-query` `^5.101.4` → `^5.102.4` (minor)

- 6a3871f: Bump dependencies from Dependabot ([#241](https://github.com/open-mapsight/mapsight/pull/241)):

    - `vite` `^8.2.1` → `^8.2.2` (patch)

- 2674b27: Bump dependencies from Dependabot ([#259](https://github.com/open-mapsight/mapsight/pull/259)):

    - `react-router-dom` `^7.18.2` → `^7.18.3` (patch)

- 2674b27: Bump dependencies from Dependabot ([#261](https://github.com/open-mapsight/mapsight/pull/261)):

    - `terser` `^5.50.0` → `^5.51.2` (minor)

- Updated dependencies [`2ce2629`, `0a24a14`, `35b1990`, `587c6ff`, `d0e3c5c`, `b33af3d`, `99f002d`, `6a3871f`, `2674b27`, `d45568d`, `0968fcd`, `d2e7d5f`, `43650f5`, `0ac9dc5`, `b86fef3`, `4ffedd1`, `696fbe4`, `691da32`, `85af82f`, `d04c5e0`, `90ea3c9`, `95b10f7`, `cd691ac`, `26ea30d`, `e08f7c3`, `d45d5be`, `2bbb899`, `9ba015e`, `13c7a7a`, `0cdb4a1`, `d851d54`, `85ad6ef`, `e6384ba`, `9602d5a`, `51c4d1b`, `a717fb7`, `fc2abea`]:
    - `@mapsight/core@14.6.0 → 14.6.1` (patch)
    - `@mapsight/ui@7.5.0 → 7.6.0` (minor)
    - `@mapsight/lib-ol@4.2.3 → 4.2.4` (patch)
    - `@mapsight/count-aggregator-ui@3.1.0 → 3.1.1` (patch)
    - `@mapsight/traffic-style@5.5.0 → 5.5.1` (patch)

## 0.1.4

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).
- Updated dependencies [`114126c`, `5de7693`, `d0334aa`, `3539440`, `65ce23a`, `cb180eb`, `0b2f8a8`, `c58c407`, `1710d90`]:
    - `@mapsight/count-aggregator-api@1.2.1 → 1.3.0` (minor)
    - `@mapsight/count-aggregator-ui@2.0.2 → 3.0.0` (major)
    - `@mapsight/traffic-style@5.3.2 → 5.4.0` (minor)
    - `@mapsight/core@14.4.2 → 14.5.0` (minor)
    - `@mapsight/lib-ol@4.2.1 → 4.2.2` (patch)
    - `@mapsight/ui@7.3.2 → 7.4.0` (minor)
    - `@mapsight/lib-js@3.0.5 → 3.0.6` (patch)

## 0.1.3

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/core@14.4.2
    - @mapsight/count-aggregator-api@1.2.1
    - @mapsight/count-aggregator-ui@2.0.2
    - @mapsight/lib-js@3.0.5
    - @mapsight/lib-ol@4.2.1
    - @mapsight/lib-redux@2.2.2
    - @mapsight/traffic-style@5.3.2
    - @mapsight/ui@7.3.2

## 0.1.2

### Patch Changes

- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
- Updated dependencies [b8b31e2]
- Updated dependencies [0ae0039]
- Updated dependencies [0ae0039]
- Updated dependencies [4cc9440]
- Updated dependencies [98e314f]
- Updated dependencies [8cf6b58]
- Updated dependencies [dd17aa3]
- Updated dependencies [7d48f25]
- Updated dependencies [b7d0ece]
- Updated dependencies [f16212e]
- Updated dependencies [7296703]
- Updated dependencies [b919f0b]
- Updated dependencies [9fa5b74]
- Updated dependencies [0acda06]
- Updated dependencies [b755930]
- Updated dependencies [ee1ed8c]
- Updated dependencies [feab8d1]
- Updated dependencies [38f03ad]
    - @mapsight/ui@7.3.0
    - @mapsight/count-aggregator-ui@2.0.0
    - @mapsight/core@14.4.0
    - @mapsight/count-aggregator-api@1.1.0
    - @mapsight/lib-ol@4.2.0
    - @mapsight/traffic-style@5.3.0

## 0.1.1

### Patch Changes

- Updated internal dependencies.
