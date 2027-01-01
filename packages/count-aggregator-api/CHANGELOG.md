# @mapsight/count-aggregator-api

## 1.5.5

### Patch Changes

- c15c943: Bump dependencies from Dependabot ([#653](https://github.com/open-mapsight/mapsight/pull/653)):

    - `rimraf` `^6.1.5` → `^6.1.6` (patch)

## 1.5.4

### Patch Changes

- 11b91f6: Bump dependencies from Dependabot ([#590](https://github.com/open-mapsight/mapsight/pull/590)):

    - `rimraf` `^6.1.4` → `^6.1.5` (patch)

## 1.5.3

### Patch Changes

- 0867b4a: Fix URL path segment encoding and calendar-rollover datetime validation in `@mapsight/count-aggregator-api`, and fix failed station-type display cache eviction, `ChartTypeSelect` default/option alignment, wizard state resets on `appId` change, accessible loading/error feedback, and wizard accessibility (`aria-current="step"`, step focus management, and unique `useId()` IDs) in `@mapsight/count-aggregator-ui`.

## 1.5.2

### Patch Changes

- 37abb0e: Bump dependencies from Dependabot ([#464](https://github.com/open-mapsight/mapsight/pull/464)):

    - `rimraf` `^6.1.3` → `^6.1.4` (patch)

## 1.5.1

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.

## 1.5.0

### Minor Changes

- 43ce343: Support request cancellation. Client endpoint calls accept an optional `signal`, and the typed helpers accept `{signal}` request options. The count-aggregator UI hooks pass React Query's abort signal so superseded or unmounted queries cancel their requests.

### Patch Changes

- c46c174: Add homepage and repository.directory metadata for npm package pages.

## 1.4.0

### Minor Changes

- 3d7f91a: Add `GET /{type}/raw-values` to the OpenAPI contract, typed client, and URL helpers.
- 9eb9ff8: Add UBA Luftqualitätsindex band helpers, citizen-facing AQI badges and wind-direction compass widgets, and expand smart-city icon aliases for the new station types.

## 1.3.0

### Minor Changes

- 114126c: Sync the count-aggregator OpenAPI contract with current platform station types and ignore unknown types in `GET /station-types` instead of failing the whole list.

## 1.2.1

### Patch Changes

- 01bb11d: Declare MIT license in package manifests.

## 1.2.0

### Minor Changes

- 1631abc: Replace removed `bicycleCount` station type with `bicycleSensorTotal` across the OpenAPI contract, UI, showcase demo, and smart-city icon aliases.

## 1.1.0

### Minor Changes

- 0ae0039: Add bucket metric semantics, datetime values queries, and station-type metadata to the OpenAPI client.
- 98e314f: Add station-type unit and precision display for count-aggregator charts from platform metadata.

### Patch Changes

- 4cc9440: Export station type categories from the API client and add `groupStationTypesByCategory` for hub-style UIs.

## 1.0.0

### Major Changes

- 2478d7b: Initial release of the count-aggregator API client: OpenAPI contract, generated Zod schemas, typed fetch client, URL helpers, and fixtures/tests.

    ***
