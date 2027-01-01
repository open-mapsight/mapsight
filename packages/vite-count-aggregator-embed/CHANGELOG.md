# @mapsight/vite-count-aggregator-embed

## 0.2.11

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `vite` `^8.4.4` → `^8.4.5` (patch)

- Updated dependencies [`c15c943`]:
    - `@mapsight/vite-host-embed@1.1.12 → 1.1.13` (patch)

## 0.2.10

### Patch Changes

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`2c40482`]:
    - `@mapsight/vite-host-embed@1.1.11 → 1.1.12` (patch)

## 0.2.9

### Patch Changes

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `vite` `^8.4.1` → `^8.4.4` (patch)

- Updated dependencies [`11b91f6`]:
    - `@mapsight/vite-host-embed@1.1.10 → 1.1.11` (patch)

## 0.2.8

### Patch Changes

- 7a7705c: Fix edge cases in the Vite host embed and count-aggregator embed plugins:

    - Emit valid Apache `<FilesMatch>` regexes when `embedTypeEntries` is empty (no leading `|` empty branch) and escape regex metacharacters in entry and stylesheet names.
    - Rewrite quoted (`url("/img/...")`, `url('/img/...')`) and whitespace-padded CSS `url()` paths without double-prefixing already-rewritten, `data:`, or `http(s):` URLs.
    - Skip copying missing `public/img` (and missing `assets/` during count-aggregator finalization) cleanly instead of crashing with `ENOENT`.
    - Derive the dev runtime entry alias from `runtimeEntryFile`, `embedTypeEntries[runtimeEntry]`, or `entries/<runtimeEntry>.ts` in that precedence order (custom `runtimeEntry` names previously fell back to `entries/embed.ts` in dev mode; `runtimeEntry: "embed"` keeps `entries/embed.ts` by default) and preserve query strings on dev path rewrites.

- Updated dependencies [`7a7705c`, `e1bc736`, `e2d565d`]:
    - `@mapsight/vite-host-embed@1.1.9 → 1.1.10` (patch)

## 0.2.7

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `vite` `^8.3.8` → `^8.4.1` (minor)

- Updated dependencies [`3285cba`]:
    - `@mapsight/vite-host-embed@1.1.8 → 1.1.9` (patch)

## 0.2.6

### Patch Changes

- 3741cca: Bump dependencies from Dependabot ([#487](https://github.com/open-mapsight/mapsight/pull/487)):

    - `vite` `^8.3.5` → `^8.3.8` (patch)

- Updated dependencies [`3741cca`]:
    - `@mapsight/vite-host-embed@1.1.7 → 1.1.8` (patch)

## 0.2.5

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.
- Updated dependencies [`374a3e4`, `b4d67eb`]:
    - `@mapsight/vite-host-embed@1.1.6 → 1.1.7` (patch)

## 0.2.4

### Patch Changes

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `vite` `^8.2.2` → `^8.3.0` (minor)

- 63cf309: Bump dependencies from Dependabot ([#363](https://github.com/open-mapsight/mapsight/pull/363)):

    - `vite` `^8.3.0` → `^8.3.3` (patch)

- c46c174: Add homepage and repository.directory metadata for npm package pages.
- Updated dependencies [`86feccf`, `63cf309`, `c46c174`]:
    - `@mapsight/vite-host-embed@1.1.5 → 1.1.6` (patch)

## 0.2.3

### Patch Changes

- 6a3871f: Bump dependencies from Dependabot ([#241](https://github.com/open-mapsight/mapsight/pull/241)):

    - `vite` `^8.2.1` → `^8.2.2` (patch)

- Updated dependencies [`6a3871f`]:
    - `@mapsight/vite-host-embed@1.1.4 → 1.1.5` (patch)

## 0.2.2

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.
- Updated dependencies [`8666339`]:
    - `@mapsight/vite-host-embed@1.1.3 → 1.1.4` (patch)

## 0.2.1

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).
- Updated dependencies [`3539440`]:
    - `@mapsight/vite-host-embed@1.1.2 → 1.1.3` (patch)

## 0.2.0

### Minor Changes

- d999269: Add `@mapsight/vite-count-aggregator-embed`, a Vite plugin for count-aggregator app-shell CMS embed builds built on `@mapsight/vite-host-embed`.

    ***

### Patch Changes

- Updated internal dependencies.
