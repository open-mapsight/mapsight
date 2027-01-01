# mapsight-host-starter

## 0.1.17

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `rimraf` `^6.1.5` → `^6.1.6` (patch)
    - `vite` `^8.4.4` → `^8.4.5` (patch)

- Updated dependencies [`2f97256`, `a13e300`, `c15c943`, `3526316`, `7734b0d`]:
    - `@mapsight/ui@7.23.1 → 7.23.2` (patch)
    - `@mapsight/traffic-style@5.10.2 → 5.10.3` (patch)
    - `@mapsight/vite-host-embed@1.1.12 → 1.1.13` (patch)

## 0.1.16

### Patch Changes

- 6e1dc8f: Dialogs and menus stay out of the first load. The vendor group in the Vite config also matched `react-modal` and `react-aria`; with `tags: ["$initial"]` it only takes what the page needs at the start. If you copied a starter earlier, add that line, too. It needs Vite 8.1 or newer.
- Updated dependencies [`0676308`, `6e1dc8f`, `9b33f7b`, `0ec80ef`]:
    - `@mapsight/ui@7.22.0 → 7.23.0` (minor)

## 0.1.15

### Patch Changes

- f0466e9: Remove the `zod` alias and dependency. The alias pointed bundlers at the CommonJS build of `zod`, which cannot be tree-shaken. Without it, visitors download 67 to 88 KB less JavaScript (gzipped). If you copied a starter earlier, remove `zodAlias` from your bundler config, too.
- Updated dependencies [`75a6023`, `60c30a4`, `2842584`, `58458f1`, `5feacc1`, `ffcf0a6`, `3c5f9ac`, `5b98958`, `53c7738`, `25e138f`, `7227671`, `46e9206`, `e6d547b`, `60b64d9`, `15a8b01`, `e6c9f4d`, `0c833bb`, `2c40482`]:
    - `@mapsight/ui@7.21.1 → 7.22.0` (minor)
    - `@mapsight/lib-ol@4.4.5 → 4.4.6` (patch)
    - `@mapsight/traffic-style@5.10.1 → 5.10.2` (patch)
    - `@mapsight/vite-host-embed@1.1.11 → 1.1.12` (patch)

## 0.1.14

### Patch Changes

- 03b3b0a: Bump dependencies from Dependabot ([#589](https://github.com/open-mapsight/mapsight/pull/589)):

    - `@types/node` `^24.19.4` → `^24.19.5` (patch)
    - `@types/react` `^19.3.3` → `^19.3.4` (patch)

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `rimraf` `^6.1.4` → `^6.1.5` (patch)
    - `vite` `^8.4.1` → `^8.4.4` (patch)

- Updated dependencies [`957b8ee`, `03b3b0a`, `11b91f6`, `26ff2c3`, `684df07`, `ace76c6`]:
    - `@mapsight/traffic-style@5.9.0 → 5.10.0` (minor)
    - `@mapsight/ui@7.20.0 → 7.20.1` (patch)
    - `@mapsight/vite-host-embed@1.1.10 → 1.1.11` (patch)
    - `@mapsight/lib-ol@4.4.4 → 4.4.5` (patch)

## 0.1.13

### Patch Changes

- 3817457: Fix `timeFilter` empty-range handling, query-string encoding, `TimeFilter` UI bugs, and `mapsight-host-starter` preset/mount issues:

    - `@mapsight/ui-headless`: prevent `timeFilter` from throwing `unreachable()` when `allowEmpty: true` and neither `fromDate` nor `toDate` is set (falling back to the current timestamp lower bound) and compare ISO 8601 timestamps numerically via `Date.parse()`; encode values with `encodeURIComponent()` and preserve `#hash` fragments in `query-string` helpers; add the `"to"` translation entry (`"bis"` / `"to"`).
    - `@mapsight/ui`: fix `TimeFilter` Redux selectors to read `options.fromDate`/`options.toDate` (with legacy flat fallback), sync mounted `flatpickr` selections and `minDate`/`maxDate` constraints on mount and external Redux updates, destroy `flatpickr` instances on unmount, parse/format dates consistently in UTC with zero-padded days, generate unique input IDs with `useId()`, and provide an accessible label for the end-date input.
    - `mapsight-host-starter`: bind the demo interactive features layer to the `"demo"` feature source so map markers render, and mount immediately when `document.readyState !== "loading"` in the module snippet.

- 5000d15: Fix the Vite vendor chunk regex (`/node_modules\/(react|redux|reselect)/`) so React, Redux, and Reselect are grouped into the dedicated `react-redux` chunk as intended. Also tighten Turborepo build input exclusions across emitting packages to omit test/fixture files and include `packages/ui-headless/*` in starter CI path classification.
- Updated dependencies [`2ce68fe`, `3cf3338`, `e1bc736`, `b29563b`, `3817457`, `fa66ef5`, `44114bf`, `7a7705c`, `57f74cd`, `aa08cc1`, `333c2c8`, `c0fcb30`, `f7d2165`, `3aacf89`, `1dda914`, `abb6c68`, `6cd3ca8`, `cb008ef`, `7ec2352`, `e2d565d`]:
    - `@mapsight/ui@7.19.0 → 7.20.0` (minor)
    - `@mapsight/lib-ol@4.4.3 → 4.4.4` (patch)
    - `@mapsight/traffic-style@5.8.3 → 5.9.0` (minor)
    - `@mapsight/vite-host-embed@1.1.9 → 1.1.10` (patch)

## 0.1.12

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `vite` `^8.3.8` → `^8.4.1` (minor)

- Updated dependencies [`39de4ee`, `3285cba`, `db1290d`, `ae04b41`, `7856be2`]:
    - `@mapsight/traffic-style@5.8.1 → 5.8.2` (patch)
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)
    - `@mapsight/lib-ol@4.4.1 → 4.4.2` (patch)
    - `@mapsight/vite-host-embed@1.1.8 → 1.1.9` (patch)
    - `@mapsight/ui@7.16.0 → 7.17.0` (minor)

## 0.1.11

### Patch Changes

- fa97ce4: Bump dependencies from Dependabot ([#501](https://github.com/open-mapsight/mapsight/pull/501)):

    - `@types/node` `^24.19.2` → `^24.19.4` (patch)
    - `@types/react` `^19.3.0` → `^19.3.3` (patch)

- Updated dependencies [`d60a54b`, `fa97ce4`, `01ebb3a`, `d6368b3`, `6b103f6`, `275d18e`, `7afdb15`, `4826cb8`, `62cfd95`]:
    - `@mapsight/ui@7.13.0 → 7.14.0` (minor)

## 0.1.10

### Patch Changes

- 37abb0e: Bump dependencies from Dependabot ([#464](https://github.com/open-mapsight/mapsight/pull/464)):

    - `rimraf` `^6.1.3` → `^6.1.4` (patch)

- 898baf5: Bump dependencies from Dependabot ([#486](https://github.com/open-mapsight/mapsight/pull/486)):

    - `sass` `^1.107.1` → `^1.108.2` (minor)

- 3741cca: Bump dependencies from Dependabot ([#487](https://github.com/open-mapsight/mapsight/pull/487)):

    - `vite` `^8.3.5` → `^8.3.8` (patch)

- Updated dependencies [`37abb0e`, `898baf5`, `3741cca`, `3fbb08f`, `0e943b2`, `5aeedad`, `e97c0f7`, `457a760`, `02cbd9f`]:
    - `@mapsight/traffic-style@5.7.0 → 5.8.0` (minor)
    - `@mapsight/ui@7.12.1 → 7.13.0` (minor)
    - `@mapsight/vite-host-embed@1.1.7 → 1.1.8` (patch)
    - `@mapsight/lib-ol@4.3.4 → 4.4.0` (minor)

## 0.1.9

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- Updated dependencies [`6f5e113`, `374a3e4`, `b4d67eb`]:
    - `@mapsight/ui@7.10.0 → 7.10.1` (patch)
    - `@mapsight/vite-host-embed@1.1.6 → 1.1.7` (patch)
    - `@mapsight/lib-ol@4.3.2 → 4.3.3` (patch)

## 0.1.8

### Patch Changes

- 133cf96: Bump dependencies from Dependabot ([#396](https://github.com/open-mapsight/mapsight/pull/396)):

    - `react` `^19.3.0` → `^19.3.1` (patch)
    - `react-dom` `^19.3.0` → `^19.3.1` (patch)
    - `sass` `^1.105.0` → `1.105.1` (patch)

- Updated dependencies [`4e0a815`, `133cf96`, `7a399a1`, `f96b0e4`, `c823f15`, `926e08f`, `017e11c`, `8ce5ee0`]:
    - `@mapsight/ui@7.8.0 → 7.9.0` (minor)
    - `@mapsight/lib-ol@4.3.0 → 4.3.1` (patch)
    - `@mapsight/traffic-style@5.5.3 → 5.5.4` (patch)

## 0.1.7

### Patch Changes

- dd49f24: Bump dependencies from Dependabot ([#367](https://github.com/open-mapsight/mapsight/pull/367)):

    - `@types/node` `^24.19.1` → `^24.19.2` (patch)
    - `zod` `^4.6.5` → `^4.6.7` (patch)

- Updated dependencies [`dd49f24`, `79652e1`, `96cb6b4`, `37259f5`]:
    - `@mapsight/ui@7.6.3 → 7.7.0` (minor)
    - `@mapsight/lib-ol@4.2.6 → 4.3.0` (minor)

## 0.1.6

### Patch Changes

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `vite` `^8.2.2` → `^8.3.0` (minor)

- 5980a66: Bump dependencies from Dependabot ([#316](https://github.com/open-mapsight/mapsight/pull/316)):

    - `@types/node` `^24.13.3` → `^24.13.6` (patch)
    - `@types/react` `^19.2.18` → `^19.3.0` (minor)
    - `@types/react-dom` `~19.2.7` → `~19.3.0` (minor)
    - `react` `^19.2.8` → `^19.3.0` (minor)
    - `react-dom` `^19.2.8` → `^19.3.0` (minor)
    - `sass` `^1.104.0` → `^1.105.0` (minor)
    - `zod` `^4.5.4` → `^4.6.5` (minor)

- 63cf309: Bump dependencies from Dependabot ([#363](https://github.com/open-mapsight/mapsight/pull/363)):

    - `vite` `^8.3.0` → `^8.3.3` (patch)

- d35cc9f: Bump dependencies from Dependabot ([#364](https://github.com/open-mapsight/mapsight/pull/364)):

    - `@types/node` `^24.13.6` → `^24.19.1` (minor)
    - `ol` `^10.10.0` → `^10.11.0` (minor)

- Updated dependencies [`d35cc9f`, `86feccf`, `5980a66`, `63cf309`, `5dba09f`, `6e1146e`, `c46c174`, `58a9796`, `fe64ff0`, `03c85eb`, `72fce5c`, `d45d9eb`, `af0c6ca`, `fbbba81`, `8b718fc`, `e178744`, `758699b`, `1f37dea`, `bd95839`]:
    - `@mapsight/ui@7.6.2 → 7.6.3` (patch)
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)
    - `@mapsight/lib-ol@4.2.5 → 4.2.6` (patch)
    - `@mapsight/vite-host-embed@1.1.5 → 1.1.6` (patch)
    - `@mapsight/traffic-style@5.5.2 → 5.5.3` (patch)

## 0.1.5

### Patch Changes

- 093b3f0: Bump production dependencies from Dependabot ([#304](https://github.com/open-mapsight/mapsight/pull/304)):

    - `react-aria` `^3.52.0` → `^3.52.1` (patch)
    - `react-aria-components` `^1.21.0` → `^1.21.1` (patch)
    - `postcss` `^8.5.26` → `^8.5.28` (patch)
    - `sass` `^1.103.1` → `^1.104.0` (minor)
    - `@types/react-dom` `^19.2.5` → `~19.2.7` (patch)
    - `@playwright/test` `^1.62.1` → `^1.63.0` (minor)
    - `playwright` `^1.62.1` → `^1.63.0` (minor)

- Updated dependencies [`65e2528`, `093b3f0`]:
    - `@mapsight/lib-js@3.0.8 → 3.0.9` (patch)
    - `@mapsight/lib-ol@4.2.4 → 4.2.5` (patch)
    - `@mapsight/ui@7.6.1 → 7.6.2` (patch)

## 0.1.4

### Patch Changes

- 99f002d: Bump dependencies from Dependabot ([#240](https://github.com/open-mapsight/mapsight/pull/240)):

    - `@types/react-dom` `^19.2.4` → `^19.2.5` (patch)
    - `sass` `^1.102.0` → `^1.103.1` (minor)

- 6a3871f: Bump dependencies from Dependabot ([#241](https://github.com/open-mapsight/mapsight/pull/241)):

    - `vite` `^8.2.1` → `^8.2.2` (patch)

- 2674b27: Bump dependencies from Dependabot ([#260](https://github.com/open-mapsight/mapsight/pull/260)):

    - `zod` `^4.4.3` → `^4.5.4` (minor)

- Updated dependencies [`2ce2629`, `0a24a14`, `35b1990`, `99f002d`, `6a3871f`, `2674b27`, `d45568d`, `0968fcd`, `d2e7d5f`, `43650f5`, `0ac9dc5`, `b86fef3`, `4ffedd1`, `696fbe4`, `691da32`, `85af82f`, `d04c5e0`, `90ea3c9`, `95b10f7`, `cd691ac`, `26ea30d`, `e08f7c3`, `d45d5be`, `2bbb899`, `9ba015e`, `13c7a7a`, `0cdb4a1`, `d851d54`, `85ad6ef`, `e6384ba`, `9602d5a`, `51c4d1b`, `a717fb7`, `fc2abea`]:
    - `@mapsight/ui@7.5.0 → 7.6.0` (minor)
    - `@mapsight/lib-ol@4.2.3 → 4.2.4` (patch)
    - `@mapsight/traffic-style@5.5.0 → 5.5.1` (patch)
    - `@mapsight/vite-host-embed@1.1.4 → 1.1.5` (patch)

## 0.1.3

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).
- Updated dependencies [`d0334aa`, `3539440`, `65ce23a`, `cb180eb`, `c58c407`, `1710d90`]:
    - `@mapsight/traffic-style@5.3.2 → 5.4.0` (minor)
    - `@mapsight/lib-ol@4.2.1 → 4.2.2` (patch)
    - `@mapsight/vite-host-embed@1.1.2 → 1.1.3` (patch)
    - `@mapsight/ui@7.3.2 → 7.4.0` (minor)
    - `@mapsight/lib-js@3.0.5 → 3.0.6` (patch)

## 0.1.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/lib-js@3.0.5
    - @mapsight/lib-ol@4.2.1
    - @mapsight/traffic-style@5.3.2
    - @mapsight/ui@7.3.2
    - @mapsight/vite-host-embed@1.1.2

## 0.1.1

### Patch Changes

- 7d48f25: Bump dependencies from Dependabot ([#96](https://github.com/open-mapsight/mapsight/pull/96)).
- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
- Updated dependencies [5743b4a]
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
- Updated dependencies [ee02e23]
- Updated dependencies [38f03ad]
    - @mapsight/ui@7.3.0
    - @mapsight/lib-ol@4.2.0
    - @mapsight/traffic-style@5.3.0
    - @mapsight/vite-host-embed@1.1.1
