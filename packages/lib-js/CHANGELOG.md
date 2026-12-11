# @mapsight/lib-js

## 3.0.12

### Patch Changes

- 3285cba: Bump dependencies from Dependabot ([#519](https://github.com/open-mapsight/mapsight/pull/519)):

    - `@changesets/cli` `^3.0.3` → `^3.1.0` (minor)

## 3.0.11

### Patch Changes

- 2f975c0: Keep library builds cached after test-only edits and reuse incremental Core/UI typechecks during local development.

## 3.0.10

### Patch Changes

- 86feccf: Bump dependencies from Dependabot ([#315](https://github.com/open-mapsight/mapsight/pull/315)):

    - `@changesets/cli` `^3.0.2` → `^3.0.3` (patch)

- 5dba09f: Tolerate malformed query parameters and throwing plugins. `getQueryStringParameter` now decodes with `decodeURIComponent` and returns the raw value when it is not valid percent-encoding instead of throwing `URIError`. Encoded reserved characters such as `%2F`, `%26`, and `%3D` are now decoded too (previously returned verbatim). A plugin phase that throws synchronously no longer skips later plugins or escapes `render()`; the error is logged with the plugin name and `renderAsync()` still rejects with it.
- c46c174: Add homepage and repository.directory metadata for npm package pages.

## 3.0.9

### Patch Changes

- 65e2528: Bump dependencies from Dependabot ([#305](https://github.com/open-mapsight/mapsight/pull/305)):

    - `@changesets/cli` `^3.0.0` → `^3.0.2` (patch)

## 3.0.8

### Patch Changes

- 8666339: Bump dependencies from Dependabot updates and security overrides.

## 3.0.7

### Patch Changes

- 553337a: Fix FeatureList `itemAs` wrapper behaviour and `getPath` defaultValue so host list items (overrideListHtml) render again. Document the host contract and add regression tests.

## 3.0.6

### Patch Changes

- c58c407: Restore legacy embed bag helpers and host entry aliases (createEmbedBag, default plugins / hook sugar, filterFeatures, withKeyboard, global-event-hub, is-numeric) so pre-OSS CMS hosts can migrate with smaller diffs.
- 1710d90: Restore additional pre-OSS host runtime compatibility (controller `globalState` reduce arg, layout slot wiring, presentational list toggle, style-env merge) and mark those legacy surfaces `@deprecated` for removal in the next major of each package.

## 3.0.5

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.

## 3.0.4

### Patch Changes

- 49da00b: Add `shallowEqualRecords` utility for shallow comparison of string-keyed records.

## 3.0.3

### Patch Changes

- 744e584: Full release of all packages (now with github releases too?)

## 3.0.2

### Patch Changes

- d4ec483: Full release with CI (try 2)

## 3.0.1

### Patch Changes

- fdd3c3a: Full release of all packages via CI
