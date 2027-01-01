# @mapsight/vite-host-embed

## 1.1.13

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `vite` `^8.4.4` → `^8.4.5` (patch)

## 1.1.12

### Patch Changes

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

## 1.1.11

### Patch Changes

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `vite` `^8.4.1` → `^8.4.4` (patch)

## 1.1.10

### Patch Changes

- 7a7705c: Fix edge cases in the Vite host embed and count-aggregator embed plugins:

    - Emit valid Apache `<FilesMatch>` regexes when `embedTypeEntries` is empty (no leading `|` empty branch) and escape regex metacharacters in entry and stylesheet names.
    - Rewrite quoted (`url("/img/...")`, `url('/img/...')`) and whitespace-padded CSS `url()` paths without double-prefixing already-rewritten, `data:`, or `http(s):` URLs.
    - Skip copying missing `public/img` (and missing `assets/` during count-aggregator finalization) cleanly instead of crashing with `ENOENT`.
    - Derive the dev runtime entry alias from `runtimeEntryFile`, `embedTypeEntries[runtimeEntry]`, or `entries/<runtimeEntry>.ts` in that precedence order (custom `runtimeEntry` names previously fell back to `entries/embed.ts` in dev mode; `runtimeEntry: "embed"` keeps `entries/embed.ts` by default) and preserve query strings on dev path rewrites.

- e1bc736: Keep minified stylesheets minified when `rewriteCssUrlPaths` rewrites their `/img/` URLs. Vite's trailing comment line made production CSS come out expanded.
- e2d565d: Replace the custom CSS tokenizer in `rewriteCssUrlPaths` with `lightningcss`'s `Url` visitor (already installed alongside Vite 8).

## 1.1.9

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `vite` `^8.3.8` → `^8.4.1` (minor)

## 1.1.8

### Patch Changes

- 3741cca: Bump dependencies from Dependabot ([#487](https://github.com/open-mapsight/mapsight/pull/487)):

    - `vite` `^8.3.5` → `^8.3.8` (patch)

## 1.1.7

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.
- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.

## 1.1.6

### Patch Changes

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `vite` `^8.2.2` → `^8.3.0` (minor)

- 63cf309: Bump dependencies from Dependabot ([#363](https://github.com/open-mapsight/mapsight/pull/363)):

    - `vite` `^8.3.0` → `^8.3.3` (patch)

- c46c174: Add homepage and repository.directory metadata for npm package pages.

## 1.1.5

### Patch Changes

- 6a3871f: Bump dependencies from Dependabot ([#241](https://github.com/open-mapsight/mapsight/pull/241)):

    - `vite` `^8.2.1` → `^8.2.2` (patch)

## 1.1.4

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.

## 1.1.3

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).

## 1.1.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.

## 1.1.1

### Patch Changes

- ee02e23: Keep hashed JS/CSS entry assets and write the stable files as small wrappers.

## 1.1.0

### Minor Changes

- 1e0651c: Add `@mapsight/vite-host-embed`, a Vite plugin for Mapsight host embed production builds: static asset copying, CSS url rewriting, HTML snippet extraction, and optional Apache `.htaccess` generation.

    ***
