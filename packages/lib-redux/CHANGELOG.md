# @mapsight/lib-redux

## 2.4.4

### Patch Changes

- 2f97256: Bump dependencies from Dependabot ([#651](https://github.com/open-mapsight/mapsight/pull/651)):

    - `@reduxjs/toolkit` `^2.16.0` → `^2.17.0` (minor)

## 2.4.3

### Patch Changes

- 3d34589: Fix feature-interaction event option overrides (such as Shift+click multi-select), remove deleted OpenLayers interactions and controls from the map, clear all features in `ModifyInteraction` and `TranslateInteraction` `removeAllFeatures()`, and fix `createStorage` local-storage initialization, SSR safety, and corrupt-JSON handling.
- 3cf3338: Eliminate unbounded selector and path-pattern caches, optimize feature grouping and list-info checks, and avoid redundant geometry derivation (plus opt-in `shareStyles`) in cached OpenLayers style functions.
- 333c2c8: Keep the newest state as the baseline when a listener dispatches during an uncontrolled change notification, so observers no longer report a stale change on the next action.
- 06f3249: Store OpenLayers layer tags in a module-private `WeakMap` instead of mutating `__nnms3__*` properties on layer instances, replace remaining `@ts-ignore`/`@ts-expect-error` suppressions in core map interactions and vector source helpers with explicit types, and tighten `@mapsight/lib-redux` typing (`observeStateOnce`, `local-storage`, `combineSubPathReducers`, `cloneAction`, `enableAsyncDispatch`) for strict ESLint compliance.

## 2.4.2

### Patch Changes

- 3e1f85c: Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.

## 2.4.1

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `cpx2` `^9.1.0` → `^9.1.1` (patch)

- Updated dependencies [`3285cba`]:
    - `@mapsight/lib-js@3.0.11 → 3.0.12` (patch)

## 2.4.0

### Minor Changes

- 6b103f6: Add the `removeKey` reducer to `@mapsight/lib-redux/reducers/immutable` and `@mapsight/lib-redux/reducers/immutable-path`. It deletes an own key from the plain object at the path, gives the parents new references, keeps siblings and returns the same state when the key or its parent does not exist or the parent is an array. Path reducers (`set`, `merge`, `removeKey`, ...) now copy arrays along the path as arrays; before, a path through an array (for example `["list", 0, "a"]`) turned that array into an object with index keys. Missing ancestors are still created as plain objects.

### Patch Changes

- f7b795f: Bump dependencies from Dependabot ([#499](https://github.com/open-mapsight/mapsight/pull/499)):

    - `cpx2` `^9.0.3` → `^9.1.0` (minor)

## 2.3.0

### Minor Changes

- dedaf83: Preserve unchanged loaded feature data and derived indexes when applying JSON-style configuration. Add opt-in `mergeConfig`/`mergeConfigAll` actions and use them in `resetMapsightCore`, retaining selection resets, path routing and existing deep-merge value semantics.

## 2.2.5

### Patch Changes

- 2f975c0: Keep library builds cached after test-only edits and reuse incremental Core/UI typechecks during local development.
- Updated dependencies [`2f975c0`]:
    - `@mapsight/lib-js@3.0.10 → 3.0.11` (patch)

## 2.2.4

### Patch Changes

- 7dd3752: Move Lodash type declarations out of runtime dependencies.
- c46c174: Add homepage and repository.directory metadata for npm package pages.
- 58a9796: Update the shared Redux Toolkit dependency range from ^2.11.2 to ^2.13.0.
- Updated dependencies [`86feccf`, `5dba09f`, `c46c174`]:
    - `@mapsight/lib-js@3.0.9 → 3.0.10` (patch)

## 2.2.3

### Patch Changes

- 65e2528: Bump dependencies from Dependabot ([#305](https://github.com/open-mapsight/mapsight/pull/305)):

    - `cpx2` `^9.0.0` → `^9.0.3` (patch)

- Updated dependencies [`65e2528`]:
    - `@mapsight/lib-js@3.0.8 → 3.0.9` (patch)

## 2.2.2

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.
- Updated dependencies [01bb11d]
    - @mapsight/lib-js@3.0.5

## 2.2.1

### Patch Changes

- c0a1f4d: Fix dependency security alerts by resolving `shell-quote` to the patched release and upgrading the vector editor tooltip dependency to remove the vulnerable `uuid` transitive dependency.

## 2.2.0

### Minor Changes

- 49da00b: Migrate to Redux Toolkit 2, Redux 5, react-redux 9, and reselect 5; replace `createStructuredSelector` usage, prefer `@reduxjs/toolkit` exports, and update the vector-editor browser renderer to React 18 `createRoot`.

### Patch Changes

- Updated internal dependencies.

## 2.1.0

### Minor Changes

- 5eede53: Prepare to move to redux toolkit, cleanup types, cleanup code

## 2.0.3

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)
- Updated dependencies [744e584]
    - @mapsight/lib-js@3.0.3

## 2.0.2

### Patch Changes

- d4ec483: Full release with CI (try 2)
- Updated dependencies [d4ec483]
    - @mapsight/lib-js@3.0.2

## 2.0.1

### Patch Changes

- fdd3c3a: Full release of all packages via CI
- Updated dependencies [fdd3c3a]
    - @mapsight/lib-js@3.0.1
