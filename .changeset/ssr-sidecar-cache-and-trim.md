---
"@mapsight/ssr-sidecar": minor
---

Add an opt-in bounded in-process `Map` feature-source cache (`MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES`, `MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS`, `MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES`) with LRU eviction, `ETag`/conditional revalidation and caller bypass, single-flight concurrency with per-request abort isolation, and `POST /v1/purge` (alongside `POST /purge`).

Add opt-in dehydrated-state trimming (`MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE=true`) to strip derived `featureSources.*.ids` and `featureSources.*.featuresById` indexes from `/v1/render` HTML and `state` responses. Both features default to off; enable dehydrated-state trimming only when browser bundles ship `@mapsight/core` `>= 14.3.0`.
