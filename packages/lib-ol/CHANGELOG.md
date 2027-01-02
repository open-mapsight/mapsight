# @mapsight/lib-ol

## 4.4.6

### Patch Changes

- 7227671: Messages in the console now point to real problems. In development, a style name that the compiled style sheet does not have gets a warning with the names it has; so far such a layer often just stayed invisible. Server rendering and a normal start no longer log errors such as "Could not initialize WithInteractions" or "mount failed, no target", and debug output such as "UPDATE MAP SIZE ON RENDER" is gone.

## 4.4.5

### Patch Changes

- 26ff2c3: React to a selection at once and open the details panel more smoothly on slow devices.

    - Highlight the selected place first, then render and open the docked panel or the details bottom sheet. The map no longer has to redraw while the panel starts to move.
    - Move the focus into the details after their first paint, about two frames later than before. Details that replace others still take the focus at once.
    - `MapController.holdSize()` accepts the space that the map will lose as `padding`. Fits then start during the hold and aim at the space that remains.
    - `skipIfInView` takes the padding of the view into account, like the fit itself does.

## 4.4.4

### Patch Changes

- 3cf3338: Eliminate unbounded selector and path-pattern caches, optimize feature grouping and list-info checks, and avoid redundant geometry derivation (plus opt-in `shareStyles`) in cached OpenLayers style functions.
- b29563b: Fix style runtime and compiler bugs:

    - `@mapsight/traffic-style`: stop triggering infinite map re-renders when runtime icons resolve to `null`/`undefined`, deduplicate concurrent in-flight lookups per `(cache, cacheKey)`, catch rejected `cache.get()` calls cleanly, and clean up pending feature registrations on failure.
    - `@mapsight/lib-ol`: preserve valid falsy feature properties (`0`, `false`, `""`, `null`) in `createPropsFilter`, include `"regularShape"` in `IMAGE_TYPES` to avoid constructing duplicate `RegularShape` instances, and coerce numeric/array CSS style values cleanly while guarding `NaN`.
    - `@mapsight/vector-style-compiler`: preserve `.group` selectors following pseudo-states in `mapSelector`, insert special `$` sequences literally in `Replacer`, and fix `regularShape-*` casing in the README example.

## 4.4.3

### Patch Changes

- 3e1f85c: Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.

## 4.4.2

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `tsc-alias` `^1.9.10` → `^1.9.12` (patch)

- Updated dependencies [`3285cba`]:
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)

## 4.4.1

### Patch Changes

- ed0c2c9: - `@mapsight/vector-style-compiler`: fix 20 inert lowercase, dead, or misspelled IDE metadata property names in `custom-css-properties.json` and generated IDE metadata; prevent properties ending in `-value` (such as `text-value`) from colliding with the internal `{value}` leaf marker during code generation; bind `state` from `props["state"]` and include `"state"` in `allowedProps` when stylesheets use pseudo-state selectors (`:selected`, `#style :selected`).
    - `@mapsight/lib-ol`: treat nested `{value: ...}` declarations under style constructors as child properties instead of primitive leaf values in `declarationToStyle`.
    - `@mapsight/traffic-style`: export `"."` and `"./default"` (with `default.d.ts`) from `package.json` for the precompiled default style function.
    - `@mapsight/ui`: export `"."` from `package.json` so `import {create} from "@mapsight/ui"` resolves; `@mapsight/ui/index` keeps working. Correct the package layout table in `README.md`.

## 4.4.0

### Minor Changes

- 3fbb08f: Support `minOpacity` on fill and stroke declarations as a lower bound for the effective paint alpha, and `widthOffset` on strokes to widen the resolved width.

## 4.3.4

### Patch Changes

- a648019: Add the compact `fa-restroom+fa-wheelchair` composite to the existing optional Font Awesome pictogram pack, reusing its restroom and wheelchair glyphs. Support horizontal compositions with one shared frame and full-sized glyphs across all variants. Carry independent bitmap dimensions through runtime styles, OpenLayers and proportional UI/list rendering; preserve existing square icons and compact text labels. Include the runtime dimension helper in compiler imports and IDE metadata.

    Convert computed circle radii to numbers before constructing OpenLayers selection halos. Declare traffic-style’s direct lib-js dependency used by its precompiled style.

## 4.3.3

### Patch Changes

- b4d67eb: Refresh compatible runtime and build dependencies, including React Redux, TanStack Query, Vite, Next.js, and Sass 1.106.1 with its empty-attribute-selector fix. Update transitive build tools to patched versions.

## 4.3.2

### Patch Changes

- 2f975c0: Keep library builds cached after test-only edits and reuse incremental Core/UI typechecks during local development.
- Updated dependencies [`2f975c0`]:
    - `@mapsight/lib-js@3.0.10 → 3.0.11` (patch)

## 4.3.1

### Patch Changes

- 7a399a1: Bump dependencies from Dependabot ([#397](https://github.com/open-mapsight/mapsight/pull/397)):

    - `tsc-alias` `^1.9.7` → `^1.9.8` (patch)

## 4.3.0

### Minor Changes

- 96cb6b4: Add `extrusionRoof`, `extrusionLitWalls` and `extrusionShadedWalls` geometry derivations that draw polygons, including courtyard walls, as pseudo-3D blocks. Heights come from the style group's `extrusion-height`; invalid or non-positive values keep a flat footprint. Derived geometry caching is bounded and supports GeometryCollection children.

### Patch Changes

- 79652e1: Bump dependencies from Dependabot ([#368](https://github.com/open-mapsight/mapsight/pull/368)):

    - `tsc-alias` `^1.9.5` → `^1.9.7` (patch)

## 4.2.6

### Patch Changes

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `tsc-alias` `^1.9.4` → `^1.9.5` (patch)

- 6e1146e: Document the `keepZoom` and `skipIfInView` fit options and export the named constants `DEFAULT_FIT_DURATION`, `DEFAULT_FIT_PADDING`, `DEFAULT_FIT_MAX_ZOOM` (map/fitToExtent) and `DEFAULT_CENTER_DURATION` (view/centerOnFeature) in place of inline magic numbers. No behavior change.
- d35cc9f: Support nullable map targets in OpenLayers 10.11 transition helpers.
- c46c174: Add homepage and repository.directory metadata for npm package pages.
- Updated dependencies [`86feccf`, `5dba09f`, `c46c174`]:
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)

## 4.2.5

### Patch Changes

- 65e2528: Bump dependencies from Dependabot ([#305](https://github.com/open-mapsight/mapsight/pull/305)):

    - `tsc-alias` `^1.9.3` → `^1.9.4` (patch)

- Updated dependencies [`65e2528`]:
    - `@mapsight/lib-js@3.0.8 → 3.0.9` (patch)

## 4.2.4

### Patch Changes

- 0a24a14: Union compiled style `allowedProps` into the OpenLayers feature-update allowlist so host `attr()` keys restyle on poll.
- 35b1990: Skip OpenLayers feature rewrites when a poll rereads the same geometry and core style keys.
- 2674b27: Bump dependencies from Dependabot ([#261](https://github.com/open-mapsight/mapsight/pull/261)):

    - `tsc-alias` `^1.9.2` → `^1.9.3` (patch)

- 0968fcd: Skip OpenLayers `Icon` construction when `icon` is `none` or `src` is empty so area styles can still paint.

## 4.2.3

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.
- Updated dependencies [`8666339`]:
    - `@mapsight/lib-js@3.0.7 → 3.0.8` (patch)

## 4.2.2

### Patch Changes

- 3539440: Bump dependencies from Dependabot ([#149](https://github.com/open-mapsight/mapsight/pull/149)).
- Updated dependencies [`c58c407`, `1710d90`]:
    - `@mapsight/lib-js@3.0.5 → 3.0.6` (patch)

## 4.2.1

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/lib-js@3.0.5

## 4.2.0

### Minor Changes

- 8cf6b58: Expose `geometryCollectionIndex` and `geometryCollectionTypeIndex` in the vector style env while styling `GeometryCollection` children.

### Patch Changes

- 9fa5b74: Apply fill and stroke opacity declarations to paint color alpha.

## 4.1.0

### Minor Changes

- 49da00b: Add composable runtime icons: pictogram-based templates and `mapsightIconId` parsing in traffic-style (with configurable default xsmall/small icon zoom levels), async rasterization with volatile style-cache invalidation in lib-ol and vector-style-compiler, plus `useMapsightIcon` and a runtime icon style plugin in ui.
- 8d3ccfc: Add `getGeoJsonFeatureSortAnchor` in lib-ol and use it for distance sorting in the feature list. TypeScriptify list components, add tag-switcher and filter toggle controls, extract `MapsightIcon`, and fix a feature-source autoload loop.

    ***

### Patch Changes

- Updated internal dependencies.

## 4.0.3

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)
- Updated dependencies [744e584]
    - @mapsight/lib-js@3.0.3

## 4.0.2

### Patch Changes

- d4ec483: Full release with CI (try 2)
- Updated dependencies [d4ec483]
    - @mapsight/lib-js@3.0.2

## 4.0.1

### Patch Changes

- fdd3c3a: Full release of all packages via CI
- Updated dependencies [fdd3c3a]
    - @mapsight/lib-js@3.0.1
