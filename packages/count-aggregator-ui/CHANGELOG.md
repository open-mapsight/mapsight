# @mapsight/count-aggregator-ui

## 3.5.1

### Patch Changes

- a13e300: Bump dependencies from Dependabot ([#652](https://github.com/open-mapsight/mapsight/pull/652)):

    - `flatpickr` `^4.6.13` → `(removed)` (unknown)
    - `flatpickr-ce` `(none)` → `^4.14.0` (unknown)
    - `react-flatpickr` `^4.0.11` → `^4.1.0` (minor)

- Updated dependencies [`2f97256`, `a13e300`, `c15c943`, `3526316`, `7734b0d`]:
    - `@mapsight/ui@7.23.1 → 7.23.2` (patch)
    - `@mapsight/traffic-style@5.10.2 → 5.10.3` (patch)
    - `@mapsight/count-aggregator-api@1.5.4 → 1.5.5` (patch)

## 3.5.0

### Minor Changes

- f955427: Charts can now be read without seeing them. Each chart has a name with its stations, metric and the period it draws. The left and right arrow keys announce date, series and value, once per move. The small charts in feature details do the same; before, they had no name and ran date and value together.

    The wizard and the overview charts also show a summary before each chart (period, total, highest and lowest value with their times) and a "Show as table" button below it. The table has the rows of the CSV export, including both readings of the hour that repeats in autumn. Both use all measurements, even when the chart is cut off at 5,000 points.

    To keep the previous layout, set `features.chartSummary` and `features.chartTable` to `false`. For standalone charts, render the new `TimeSeriesSummary` and `TimeSeriesTable` with the props of `TimeSeriesChart`.

    The dates and numbers of the axis and the tooltip now follow `config.locale` if it is set. Until now they always followed `document.documentElement.lang`. They change for you if the two are different languages: a page with `lang="de"` and `locale: "en"` now shows English dates and numbers in its charts. If the language is the same, the region of the page still counts, such as `en-GB`. Leave `locale` out to keep the format of the page.

    A standalone `TimeSeriesChart` without `selectedMetrics` no longer adds the metric to each series in the tooltip when all series have the same one. If two values fall into the same minute, the tooltip shows seconds.

    All new texts are in German and English and can be overridden with `translations`. `mountSmartCityMetrics` now accepts `translations` too.

### Patch Changes

- Updated dependencies [`0676308`, `6e1dc8f`, `9b33f7b`, `0ec80ef`]:
    - `@mapsight/ui@7.22.0 → 7.23.0` (minor)

## 3.4.0

### Minor Changes

- cf6513d: Charts now show the local time of the station, as the API sends it. Before, visitors in Germany saw times one hour late in winter and two hours late in summer, and visitors west of Greenwich saw days, months and years shifted back by one. Axis labels now follow the page language instead of the browser language.

    Standalone `TimeSeriesChart` still uses browser-local dates by default. Set `dateFields="utc"` for dates from the package's hooks and mappers.

    A missing minimum, maximum or average is no longer replaced by the station's default metric.

### Patch Changes

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`75a6023`, `60c30a4`, `2842584`, `58458f1`, `5feacc1`, `ffcf0a6`, `3c5f9ac`, `5b98958`, `53c7738`, `25e138f`, `7227671`, `46e9206`, `e6d547b`, `60b64d9`, `15a8b01`, `e6c9f4d`, `0c833bb`, `2c40482`]:
    - `@mapsight/ui@7.21.1 → 7.22.0` (minor)
    - `@mapsight/traffic-style@5.10.1 → 5.10.2` (patch)

## 3.3.2

### Patch Changes

- 0867b4a: Fix URL path segment encoding and calendar-rollover datetime validation in `@mapsight/count-aggregator-api`, and fix failed station-type display cache eviction, `ChartTypeSelect` default/option alignment, wizard state resets on `appId` change, accessible loading/error feedback, and wizard accessibility (`aria-current="step"`, step focus management, and unique `useId()` IDs) in `@mapsight/count-aggregator-ui`.
- Updated dependencies [`2ce68fe`, `0867b4a`, `3cf3338`, `e1bc736`, `b29563b`, `3817457`, `fa66ef5`, `44114bf`, `57f74cd`, `aa08cc1`, `333c2c8`, `c0fcb30`, `f7d2165`, `3aacf89`, `1dda914`, `abb6c68`, `6cd3ca8`, `cb008ef`, `7ec2352`]:
    - `@mapsight/ui@7.19.0 → 7.20.0` (minor)
    - `@mapsight/count-aggregator-api@1.5.2 → 1.5.3` (patch)
    - `@mapsight/traffic-style@5.8.3 → 5.9.0` (minor)

## 3.3.1

### Patch Changes

- 39de4ee: Bump dependencies from Dependabot ([#518](https://github.com/open-mapsight/mapsight/pull/518)):

    - `recharts` `^3.11.1` → `^3.11.3` (patch)
    - `tailwind-merge` `^3.7.1` → `^3.7.3` (patch)

- Updated dependencies [`39de4ee`, `db1290d`, `ae04b41`, `7856be2`]:
    - `@mapsight/traffic-style@5.8.1 → 5.8.2` (patch)
    - `@mapsight/ui@7.16.0 → 7.17.0` (minor)

## 3.3.0

### Minor Changes

- db5e0c1: Add an opt-in `comparisonTooltip: "compact"` app setting with short station identifiers, metric labels and colour swatches. Full labels remain the default, and single-series tooltips retain their existing labels.

    Fix intraday axis ticks for multi-day ranges, break line and area charts at missing resolution buckets without treating gaps as measurements, and disambiguate duplicate station names using existing station metadata. Raw values stay connected; `TimeSeriesChart` accepts `breakAtGaps={false}` for other irregular series. Export `buildStationLabels` for custom station selectors.

### Patch Changes

- fa97ce4: Bump dependencies from Dependabot ([#501](https://github.com/open-mapsight/mapsight/pull/501)):

    - `@tanstack/react-query` `^5.107.1` → `^5.108.4` (minor)
    - `recharts` `^3.10.1` → `^3.11.1` (minor)
    - `tailwind-merge` `^3.7.0` → `^3.7.1` (patch)

- Updated dependencies [`d60a54b`, `fa97ce4`, `01ebb3a`, `d6368b3`, `6b103f6`, `275d18e`, `7afdb15`, `4826cb8`, `62cfd95`]:
    - `@mapsight/ui@7.13.0 → 7.14.0` (minor)

## 3.2.2

### Patch Changes

- b74b9b7: Bump dependencies from Dependabot ([#461](https://github.com/open-mapsight/mapsight/pull/461)):

    - `@tailwindcss/cli` `^4.3.3` → `^4.3.4` (patch)

- 93f193b: Bump dependencies from Dependabot ([#485](https://github.com/open-mapsight/mapsight/pull/485)):

    - `@tailwindcss/cli` `^4.3.4` → `^4.3.5` (patch)

- 898baf5: Bump dependencies from Dependabot ([#486](https://github.com/open-mapsight/mapsight/pull/486)):

    - `@tanstack/react-query` `^5.105.0` → `^5.107.1` (minor)

- Updated dependencies [`37abb0e`, `898baf5`, `0e943b2`, `3fbb08f`, `5aeedad`, `e97c0f7`, `457a760`, `02cbd9f`]:
    - `@mapsight/count-aggregator-api@1.5.1 → 1.5.2` (patch)
    - `@mapsight/traffic-style@5.7.0 → 5.8.0` (minor)
    - `@mapsight/ui@7.12.1 → 7.13.0` (minor)

## 3.2.1

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- Updated dependencies [`6f5e113`, `374a3e4`, `b4d67eb`]:
    - `@mapsight/ui@7.10.0 → 7.10.1` (patch)
    - `@mapsight/count-aggregator-api@1.5.0 → 1.5.1` (patch)

## 3.2.0

### Minor Changes

- 3ea8162: Allow hosts to configure wizard and chart section headings with `sectionHeadingAs` so embedded sections fit the page outline.

### Patch Changes

- 133cf96: Bump dependencies from Dependabot ([#396](https://github.com/open-mapsight/mapsight/pull/396)):

    - `@tanstack/react-query` `^5.104.2` → `^5.104.5` (patch)

- 8ce5ee0: Allow feature details to omit their landmark inside a named sheet via `landmark={false}`, remove nested banner semantics, avoid empty page headings, keep collapsed scroll regions out of the tab order, and preserve layer-switcher hover/focus contrast. Give station and date inputs accessible names and a visible keyboard focus indicator on station selection.

    Support config/target navigation timeouts in accessibility audits, correct fixed-position visibility checks, and return a nonzero exit code for incomplete runs or invalid baseline gates.

- Updated dependencies [`4e0a815`, `133cf96`, `f96b0e4`, `c823f15`, `926e08f`, `017e11c`, `8ce5ee0`]:
    - `@mapsight/ui@7.8.0 → 7.9.0` (minor)
    - `@mapsight/traffic-style@5.5.3 → 5.5.4` (patch)

## 3.1.4

### Patch Changes

- dd49f24: Bump dependencies from Dependabot ([#367](https://github.com/open-mapsight/mapsight/pull/367)):

    - `@tanstack/react-query` `^5.104.1` → `^5.104.2` (patch)

- Updated dependencies [`dd49f24`, `37259f5`]:
    - `@mapsight/ui@7.6.3 → 7.7.0` (minor)

## 3.1.3

### Patch Changes

- a65a96e: Fix preset delete button contrast, accessible name, focus ring, and target size
- 43ce343: Support request cancellation. Client endpoint calls accept an optional `signal`, and the typed helpers accept `{signal}` request options. The count-aggregator UI hooks pass React Query's abort signal so superseded or unmounted queries cancel their requests.
- 5980a66: Bump dependencies from Dependabot ([#316](https://github.com/open-mapsight/mapsight/pull/316)):

    - `@tanstack/react-query` `^5.102.4` → `^5.103.2` (minor)
    - `tailwind-merge` `^3.3.1` → `^3.7.0` (minor)

- d35cc9f: Bump dependencies from Dependabot ([#364](https://github.com/open-mapsight/mapsight/pull/364)):

    - `@tanstack/react-query` `^5.103.2` → `^5.104.1` (minor)

- c46c174: Add homepage and repository.directory metadata for npm package pages.
- Updated dependencies [`d35cc9f`, `43ce343`, `5980a66`, `5dba09f`, `c46c174`, `58a9796`, `fe64ff0`, `03c85eb`, `72fce5c`, `d45d9eb`, `af0c6ca`, `fbbba81`, `8b718fc`, `e178744`, `758699b`, `1f37dea`, `bd95839`]:
    - `@mapsight/ui@7.6.2 → 7.6.3` (patch)
    - `@mapsight/count-aggregator-api@1.4.0 → 1.5.0` (minor)
    - `@mapsight/traffic-style@5.5.2 → 5.5.3` (patch)

## 3.1.2

### Patch Changes

- 708841e: Align wizard datepickers with their inputs when the calendar is portaled into the count-aggregator root
- e3dcf93: Keep wizard datepickers aligned after window resize via Flatpickr's position hook
- ef16006: Show metric-widget chart hover times in the same local clock as the axis
- Updated dependencies [`4ebee20`]:
    - `@mapsight/ui@7.6.0 → 7.6.1` (patch)

## 3.1.1

### Patch Changes

- b33af3d: Show calendar dates on metric-widget chart axes for daily and coarser series
- 99f002d: Bump dependencies from Dependabot ([#240](https://github.com/open-mapsight/mapsight/pull/240)):

    - `@tanstack/react-query` `^5.101.4` → `^5.102.4` (minor)

- 2674b27: Bump dependencies from Dependabot ([#261](https://github.com/open-mapsight/mapsight/pull/261)):

    - `@testing-library/react` `^16.3.2` → `^16.3.3` (patch)

- d45568d: Remount feature-details metric widgets after a source XHR refresh so charts do not stay empty
- 4ffedd1: Compose Mapsight UI icons as SVG on first paint, including compact 1–2 character labels
- Updated dependencies [`2ce2629`, `99f002d`, `2674b27`, `d45568d`, `d2e7d5f`, `43650f5`, `0ac9dc5`, `b86fef3`, `4ffedd1`, `696fbe4`, `691da32`, `85af82f`, `d04c5e0`, `90ea3c9`, `95b10f7`, `cd691ac`, `26ea30d`, `e08f7c3`, `d45d5be`, `2bbb899`, `9ba015e`, `13c7a7a`, `0cdb4a1`, `d851d54`, `85ad6ef`, `e6384ba`, `9602d5a`, `51c4d1b`, `a717fb7`, `fc2abea`]:
    - `@mapsight/ui@7.5.0 → 7.6.0` (minor)
    - `@mapsight/traffic-style@5.5.0 → 5.5.1` (patch)

## 3.1.0

### Minor Changes

- 3d7f91a: Add wizard Rohwerte mode (`features.rawValues`) that fetches unaggregated raw values and CSV.
- 9eb9ff8: Add UBA Luftqualitätsindex band helpers, citizen-facing AQI badges and wind-direction compass widgets, and expand smart-city icon aliases for the new station types.

### Patch Changes

- 72a1544: Export `CountAggregatorProvider` and `createStationTypeAppsConfig` from the `/headless` entry for custom UIs.
- 4506976: Show formatted value and time when hovering feature-detail metric charts
- 4903225: Format metric widget last-updated dates in UTC so end-of-day `lastDateTime` stamps keep the API calendar day in timezones ahead of UTC.
- 6dba896: Export `cn`, typecheck tests from the package `tsconfig.json`, and document CMS stylesheet load order
- Updated dependencies [`3d7f91a`, `8666339`, `9eb9ff8`, `1153f61`, `e2ce340`, `b5c43bb`, `676a9fe`, `3fb5686`, `08f8e3f`, `b443c6e`, `aa41f30`, `71791b4`, `7be56da`, `b267418`, `a6a21d5`, `3f4ba18`]:
    - `@mapsight/count-aggregator-api@1.3.0 → 1.4.0` (minor)
    - `@mapsight/ui@7.4.2 → 7.5.0` (minor)

## 3.0.0

### Patch Changes

- 5de7693: Bump dependencies from Dependabot ([#139](https://github.com/open-mapsight/mapsight/pull/139)).
- Updated dependencies [`114126c`, `65ce23a`, `c58c407`, `1710d90`]:
    - `@mapsight/count-aggregator-api@1.2.1 → 1.3.0` (minor)
    - `@mapsight/ui@7.3.2 → 7.4.0` (minor)

## 2.0.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/count-aggregator-api@1.2.1
    - @mapsight/ui@7.3.2

## 2.0.1

### Patch Changes

- 1631abc: Replace removed `bicycleCount` station type with `bicycleSensorTotal` across the OpenAPI contract, UI, showcase demo, and smart-city icon aliases.
- Updated dependencies [1631abc]
- Updated dependencies [68d687a]
    - @mapsight/count-aggregator-api@1.2.0
    - @mapsight/ui@7.3.1

## 2.0.0

### Minor Changes

- 0ae0039: Add multi-metric chart series, metric selection in the wizard, and station-type-driven metric defaults from the platform API.
- 4cc9440: Export station type categories from the API client and add `groupStationTypesByCategory` for hub-style UIs.
- 98e314f: Add station-type unit and precision display for count-aggregator charts from platform metadata.

### Patch Changes

- 5743b4a: Export async status components subpath and migrate count-aggregator-ui loading states to shared QueryStatusRegion and AsyncStatusRegion.
- feab8d1: Expose smart city metric action links, data view request events, and station type count summaries.
- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
- Updated dependencies [0ae0039]
- Updated dependencies [4cc9440]
- Updated dependencies [98e314f]
- Updated dependencies [7d48f25]
- Updated dependencies [b7d0ece]
- Updated dependencies [f16212e]
- Updated dependencies [b919f0b]
- Updated dependencies [0acda06]
- Updated dependencies [b755930]
- Updated dependencies [ee1ed8c]
    - @mapsight/ui@7.3.0
    - @mapsight/count-aggregator-api@1.1.0

## 1.0.1

### Patch Changes

- 25c5f29: Improve count aggregator chart and wizard presentation.

    Charts now handle empty loaded datasets with a visible empty state, format axis
    and tooltip values with the document locale, trim metric suffixes from station
    labels, and give column charts better date-domain padding and bar spacing.

    The wizard result view now prioritizes the chart and download sections before
    the selection summary, and the date-range controls add today, last 7 days, and
    last 30 days presets while keeping the calendar popup positioned correctly
    inside the count-aggregator portal.

- Updated dependencies [25c5f29]
- Updated dependencies [25c5f29]
    - @mapsight/ui@7.2.1

## 1.0.0

### Major Changes

- 7ca8a3e: Initial release of count-aggregator React UI: station wizard, time-series charts, CSV export, metric widgets for feature details, and headless exports.

    ***

### Patch Changes

- Updated internal dependencies.
