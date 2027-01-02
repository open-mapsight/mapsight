# @mapsight/ssr-sidecar

## 0.3.0

### Minor Changes

- 0ec80ef: The sidecar now answers `504 RENDER_TIMEOUT` if the product module does not return in time. Before, such a request stayed open until the client gave up. The limit is 75 seconds, so that a page whose data is missing after the 60 seconds of `renderAsync()` still arrives. Change it with `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`, or set it to `0` for no limit.

    `render()`, `renderEnvelope()` and `renderOgImage()` get `{signal}` as second argument. The signal aborts at the timeout. If your functions already have an optional second parameter of their own, check that this does not get in the way.

## 0.2.2

### Patch Changes

- f5d6395: The startup log no longer contains the user name and password of the proxy, only its address. If your proxy has a password, consider changing it, because older logs may contain it.

    When a render fails, the log now contains the request id and the original error. The client still only gets "render failed".

## 0.2.1

### Patch Changes

- 81e87b6: Preserve explicit `state` returned by `render()` and `renderEnvelope()` in `/v1/render`, add a Node shebang and symlink-safe CLI detection for `mapsight-ssr-sidecar`, handle `SIGTERM`/`SIGINT` with graceful connection draining and cleanup, strictly validate `MAPSIGHT_SSR_PORT`, echo body `requestId` on error responses, and make `installHttpsOriginRewrite()` idempotent with clean uninstall support.

## 0.2.0

### Minor Changes

- a97daea: Add `POST /v1/og`: the product module's `renderOgImage(body)` as an `image/png` response, `404 NOT_FOUND` when there is no card

## 0.1.2

### Patch Changes

- 374a3e4: Use the native TypeScript 7 compiler for typechecks and library builds while preserving the TypeScript 6 API for existing tools and the UI's public React prop declarations.

## 0.1.1

### Patch Changes

- c46c174: Add homepage and repository.directory metadata for npm package pages.
- b02045c: Validate render request metadata. `POST /v1/render` now answers 400 when the body is not a JSON object or when `requestId` / `assetVersion` (body or `X-Request-Id` / `X-Mapsight-Asset-Version` header) is not 1–128 printable ASCII characters, instead of failing with 500. Oversized bodies now receive the 413 `BODY_TOO_LARGE` response with `Connection: close` rather than a reset socket.

## 0.1.0

### Minor Changes

- 0f5d1c2: Add a Node 24 HTML embed sidecar with `/health`, `/v1/render`, and `/purge`.
