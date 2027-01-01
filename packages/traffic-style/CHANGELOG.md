# @mapsight/traffic-style

## 5.10.3

### Patch Changes

- a13e300: Bump dependencies from Dependabot ([#652](https://github.com/open-mapsight/mapsight/pull/652)):

    - `lru-cache` `^11.6.0` → `^11.6.6` (patch)

- 3526316: Map symbols such as `museum` no longer need `blob:` in the `img-src` of a Content Security Policy. Under a strict policy, they stayed invisible, although the list showed their places. They now load through `data:` URLs, like the symbols in the list, so `img-src 'self' data:` is enough. If you added `blob:` only for these symbols, you can remove it.

## 5.10.2

### Patch Changes

- 15a8b01: Show the classic traffic signs (`stau`, `ampel`, `baustelle`, `parkhaus`, `ort` and others) again. The compiled styles asked for `sprite.png`, which the package does not contain, so these signs were invisible.

    The sprite file name now comes from `$MAPSIGHT_TRAFFIC_STYLE__SPRITE_PATH`. It is still loaded from `imagesUrl`. If you copied a sprite to `sprite.png` as a workaround, serve the file under its original name as well.

- 2c40482: You no longer need the newest version of every peer dependency. The packages now accept React 19.0, MapLibre GL 6.0, Vite 8.0, TanStack Query 5.52, `react-select` 5.9 and `ol-mapbox-style` 13.0 or newer. `@mapsight/react-native` accepts React Native 0.80 and newer, including 0.89, with React 19.1 or newer.

    `@mapsight/traffic-style` no longer lists React as an optional peer, because it does not use it.

- Updated dependencies [`7227671`]:
    - `@mapsight/lib-ol@4.4.5 → 4.4.6` (patch)

## 5.10.1

### Patch Changes

- 99ba63d: Add food and drink pictograms to the optional Font Awesome pack

## 5.10.0

### Minor Changes

- 957b8ee: Add the opt-in `showExpansion` option to `clusterFeaturesOptions`. A selected cluster is replaced with its features at once, so that the zoom pulls them apart. The area they cover appears below them and fades out shortly after the zoom. With `prefers-reduced-motion`, and while the map has visible keyboard focus, the area stays until the user zooms or selects something else.

    `features/cluster` styles the area. Set `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_FILL_COLOR` and `$MAPSIGHT_TRAFFIC_STYLE__CLUSTER_EXPANSION_STROKE_COLOR` to change its colors. Vector styles that do not use `@mapsight/traffic-style` need a rule for `[clusterExpansionArea]`.

### Patch Changes

- 03b3b0a: Bump dependencies from Dependabot ([#589](https://github.com/open-mapsight/mapsight/pull/589)):

    - `chokidar` `^6.0.0` → `^6.0.1` (patch)
    - `lru-cache` `^11.5.4` → `^11.6.0` (minor)

- Updated dependencies [`26ff2c3`]:
    - `@mapsight/lib-ol@4.4.4 → 4.4.5` (patch)

## 5.9.0

### Minor Changes

- c0fcb30: Add an opt-in Simplestyle paint mixin for GeoJSON lines and polygons. The mixin reads stroke, width, fill and opacity properties, including explicit zero values.

### Patch Changes

- b29563b: Fix style runtime and compiler bugs:

    - `@mapsight/traffic-style`: stop triggering infinite map re-renders when runtime icons resolve to `null`/`undefined`, deduplicate concurrent in-flight lookups per `(cache, cacheKey)`, catch rejected `cache.get()` calls cleanly, and clean up pending feature registrations on failure.
    - `@mapsight/lib-ol`: preserve valid falsy feature properties (`0`, `false`, `""`, `null`) in `createPropsFilter`, include `"regularShape"` in `IMAGE_TYPES` to avoid constructing duplicate `RegularShape` instances, and coerce numeric/array CSS style values cleanly while guarding `NaN`.
    - `@mapsight/vector-style-compiler`: preserve `.group` selectors following pseudo-states in `mapSelector`, insert special `$` sequences literally in `Replacer`, and fix `regularShape-*` casing in the README example.

- Updated dependencies [`3cf3338`, `b29563b`]:
    - `@mapsight/lib-ol@4.4.3 → 4.4.4` (patch)

## 5.8.3

### Patch Changes

- 3e1f85c: Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.
- Updated dependencies [`3e1f85c`]:
    - `@mapsight/lib-ol@4.4.2 → 4.4.3` (patch)

## 5.8.2

### Patch Changes

- 39de4ee: Bump dependencies from Dependabot ([#518](https://github.com/open-mapsight/mapsight/pull/518)):

    - `lru-cache` `^11.5.3` → `^11.5.4` (patch)
    - `sharp` `^0.35.5` → `^0.35.6` (patch)

- Updated dependencies [`3285cba`]:
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)
    - `@mapsight/lib-ol@4.4.1 → 4.4.2` (patch)

## 5.8.1

### Patch Changes

- ed0c2c9: - `@mapsight/vector-style-compiler`: fix 20 inert lowercase, dead, or misspelled IDE metadata property names in `custom-css-properties.json` and generated IDE metadata; prevent properties ending in `-value` (such as `text-value`) from colliding with the internal `{value}` leaf marker during code generation; bind `state` from `props["state"]` and include `"state"` in `allowedProps` when stylesheets use pseudo-state selectors (`:selected`, `#style :selected`).
    - `@mapsight/lib-ol`: treat nested `{value: ...}` declarations under style constructors as child properties instead of primitive leaf values in `declarationToStyle`.
    - `@mapsight/traffic-style`: export `"."` and `"./default"` (with `default.d.ts`) from `package.json` for the precompiled default style function.
    - `@mapsight/ui`: export `"."` from `package.json` so `import {create} from "@mapsight/ui"` resolves; `@mapsight/ui/index` keeps working. Correct the package layout table in `README.md`.
- Updated dependencies [`ed0c2c9`]:
    - `@mapsight/lib-ol@4.4.0 → 4.4.1` (patch)

## 5.8.0

### Minor Changes

- 3fbb08f: Add the opt-in `polygonInteractionEmphasis` mixin, which widens and reveals hovered and selected polygons while keeping data-driven colors.

### Patch Changes

- 37abb0e: Bump dependencies from Dependabot ([#464](https://github.com/open-mapsight/mapsight/pull/464)):

    - `markdown-table` `^3.0.4` → `^3.1.0` (minor)

- 0e943b2: Add Font Awesome pictograms for service POIs
- 5aeedad: Install fewer dependencies: `vinyl`, `merge-stream` and `fs-extra` are no longer dependencies, and `@fortawesome/free-solid-svg-icons` (used only to generate the shipped Font Awesome pictogram module) is now a development dependency. No API or CLI behaviour changes.
- 457a760: Generated style modules no longer import `@mapsight/lib-js`. The small path and replace helpers are now emitted inline, and only when a style uses them. After regenerating your styles you can remove a direct `@mapsight/lib-js` dependency from your application if nothing else needs it.
- Updated dependencies [`3fbb08f`]:
    - `@mapsight/lib-ol@4.3.4 → 4.4.0` (minor)

## 5.7.0

### Minor Changes

- e5e27f2: Allow traffic and parking signs to compose from explicit repository-owned SVG bases and symbols with optional
  background, symbol, and border color overrides. Keep existing sprite ids, original
  colors, size-specific artwork, and parking fallbacks unchanged by default.

## 5.6.0

### Minor Changes

- a648019: Add the compact `fa-restroom+fa-wheelchair` composite to the existing optional Font Awesome pictogram pack, reusing its restroom and wheelchair glyphs. Support horizontal compositions with one shared frame and full-sized glyphs across all variants. Carry independent bitmap dimensions through runtime styles, OpenLayers and proportional UI/list rendering; preserve existing square icons and compact text labels. Include the runtime dimension helper in compiler imports and IDE metadata.

    Convert computed circle radii to numbers before constructing OpenLayers selection halos. Declare traffic-style’s direct lib-js dependency used by its precompiled style.

### Patch Changes

- Updated dependencies [`a648019`]:
    - `@mapsight/lib-ol@4.3.3 → 4.3.4` (patch)

## 5.5.4

### Patch Changes

- f96b0e4: Bump dependencies from Dependabot ([#398](https://github.com/open-mapsight/mapsight/pull/398)):

    - `chokidar` `^5.0.0` → `^6.0.0` (major)

- Updated dependencies [`7a399a1`]:
    - `@mapsight/lib-ol@4.3.0 → 4.3.1` (patch)

## 5.5.3

### Patch Changes

- 5980a66: Bump dependencies from Dependabot ([#316](https://github.com/open-mapsight/mapsight/pull/316)):

    - `fs-extra` `^11.4.0` → `^11.4.1` (patch)
    - `lru-cache` `^11.5.2` → `^11.5.3` (patch)

- d35cc9f: Bump dependencies from Dependabot ([#364](https://github.com/open-mapsight/mapsight/pull/364)):

    - `sharp` `^0.35.4` → `^0.35.5` (patch)

- c46c174: Add homepage and repository.directory metadata for npm package pages.
- Updated dependencies [`86feccf`, `6e1146e`, `d35cc9f`, `c46c174`]:
    - `@mapsight/lib-ol@4.2.5 → 4.2.6` (patch)

## 5.5.2

### Patch Changes

- f21fcae: Add Font Awesome pictograms for family, accessibility, camping, and service POIs

## 5.5.1

### Patch Changes

- 99f002d: Bump dependencies from Dependabot ([#240](https://github.com/open-mapsight/mapsight/pull/240)):

    - `svgo` `^4.0.2` → `^4.1.0` (minor)

- 2674b27: Bump dependencies from Dependabot ([#260](https://github.com/open-mapsight/mapsight/pull/260)):

    - `sharp` `^0.35.3` → `^0.35.4` (patch)

- d2e7d5f: Add Font Awesome pictograms for mobility, logistics, weather, water, and civic
  POIs, and pre-bake their PNG/SVG catalog assets (including `fa-*-plain.png`)
- 4ffedd1: Compose Mapsight UI icons as SVG on first paint, including compact 1–2 character labels
- Updated dependencies [`0a24a14`, `35b1990`, `2674b27`, `0968fcd`]:
    - `@mapsight/lib-ol@4.2.3 → 4.2.4` (patch)

## 5.5.0

### Minor Changes

- e99fbdb: Add a generic `markerCaption` style on normal `#features` POIs: bigger outlined text below the icon, with optional `markerCaptionColor` and `markerCaptionHalo`.

### Patch Changes

- 9eb9ff8: Add UBA Luftqualitätsindex band helpers, citizen-facing AQI badges and wind-direction compass widgets, and expand smart-city icon aliases for the new station types.
- Updated dependencies [`8666339`]:
    - `@mapsight/lib-ol@4.2.2 → 4.2.3` (patch)

## 5.4.0

### Minor Changes

- cb180eb: Expand `@mapsight/traffic-style/icon-meta` with catalog helpers (`listIconIds`, `listComposableIconIds`, `hasIcon`, `getIconLabel`) and document them for host-app integration.

### Patch Changes

- d0334aa: Bump dependencies from Dependabot ([#141](https://github.com/open-mapsight/mapsight/pull/141)).
- Updated dependencies [`3539440`]:
    - `@mapsight/lib-ol@4.2.1 → 4.2.2` (patch)

## 5.3.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/lib-ol@4.2.1

## 5.3.1

### Patch Changes

- 1631abc: Replace removed `bicycleCount` station type with `bicycleSensorTotal` across the OpenAPI contract, UI, showcase demo, and smart-city icon aliases.

## 5.3.0

### Minor Changes

- 38f03ad: Add icon metadata helpers, fix variant fallback, align composed default pictogram icons with the legacy bitmap footprint, add a `traffic-copy-assets` CLI for filtered deploy copies, and keep the published icon catalog split to PNG/SVG-only directories.

### Patch Changes

- dd17aa3: Bump dependencies from Dependabot ([#3](https://github.com/open-mapsight/mapsight/pull/3)).
- 7d48f25: Bump dependencies from Dependabot ([#96](https://github.com/open-mapsight/mapsight/pull/96)).
- 7296703: Preserve a feature's `mapsightIconId` when layer env icon defaults are present, unless `env.mapsightIconUse` is set to `force`.
- Updated dependencies [8cf6b58]
- Updated dependencies [9fa5b74]
    - @mapsight/lib-ol@4.2.0

## 5.2.0

### Minor Changes

- 77faf3d: Add icon metadata helpers, fix variant fallback, and align composed default pictogram icons with the legacy bitmap footprint.

## 5.1.0

### Minor Changes

- 49da00b: Add composable runtime icons: pictogram-based templates and `mapsightIconId` parsing in traffic-style (with configurable default xsmall/small icon zoom levels), async rasterization with volatile style-cache invalidation in lib-ol and vector-style-compiler, plus `useMapsightIcon` and a runtime icon style plugin in ui.
- e5c52ea: Resolve map sprite and theme icon paths from style env `imagesUrl` instead of baking `/img/` at compile time. Traffic-style sprite rules use `attr(--env-imagesUrl)` with a new `$MAPSIGHT_TRAFFIC_STYLE__SPRITE_FILE` variable; MapController gains `setDefaultStyleEnv()`; ui wires `createOptions.imagesUrl` into that default env so CMS embeds can set the icon base per deploy path without rebuilding JS.
- 74568cf: Improve traffic-style icon pipeline: add Font Awesome smart-city pictograms and default ort icons, fix sprite padding and missing default build output, unify sprite/runtime icon fallback in SCSS mixins, and resolve Sass deprecation warnings.

    ***

### Patch Changes

- Updated internal dependencies.

## 5.0.6

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)
- Updated dependencies [744e584]
    - @mapsight/lib-ol@4.0.3

## 5.0.5

### Patch Changes

- d4ec483: Full release with CI (try 2)
- Updated dependencies [d4ec483]
    - @mapsight/lib-ol@4.0.2

## 5.0.4

### Patch Changes

- fdd3c3a: Full release of all packages via CI
- Updated dependencies [fdd3c3a]
    - @mapsight/lib-ol@4.0.1
