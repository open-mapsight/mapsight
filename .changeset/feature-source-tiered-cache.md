---
"@mapsight/core": minor
---

Add an opt-in multi-tier feature source cache and eviction layer at `@mapsight/core/lib/feature-sources/tiered-cache` (disabled by default with zero overhead when unused). Includes calibrated V8 L0 hot-tier byte budgeting, deterministic LRU/GDSF eviction with hysteresis and transitive active-source protection (`evictFeatureSourceData`), bounded warm memory and SSR/quota/corruption-safe IndexedDB adapters, single-flight HTTP rehydration with per-waiter `AbortSignal` isolation and `ETag`/`Last-Modified`/TTL revalidation hooks, explicit `invalidate`/`purge`/`clear` APIs, and live telemetry metrics.
