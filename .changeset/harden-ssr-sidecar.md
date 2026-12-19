---
"@mapsight/ssr-sidecar": patch
---

Preserve explicit `state` returned by `render()` and `renderEnvelope()` in `/v1/render`, add a Node shebang and symlink-safe CLI detection for `mapsight-ssr-sidecar`, handle `SIGTERM`/`SIGINT` with graceful connection draining and cleanup, strictly validate `MAPSIGHT_SSR_PORT`, echo body `requestId` on error responses, and make `installHttpsOriginRewrite()` idempotent with clean uninstall support.
