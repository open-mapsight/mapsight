---
"@mapsight/core": minor
"@mapsight/ui-headless": minor
"@mapsight/ui": minor
---

Decouple module-level SSR state for concurrent rendering across `@mapsight/core`, `@mapsight/ui-headless`, and `@mapsight/ui`. Adds isolated `FilterRegistry` scoping (`createFilterRegistry`, `runWithFilterRegistry`, `setFilterRegistryScopeResolver`) in `@mapsight/core` and per-request `MapsightRuntimeScope` isolation (`createMapsightRuntimeScope`, `runWithMapsightRuntime`, `setMapsightRuntimeScopeResolver`, `getSiteConfig`, `setSiteConfig`, `MapsightRuntimeProvider`, `useMapsightRuntime`, `useDocumentLanguage`, `useTranslate`, `useSiteConfig`) in `@mapsight/ui-headless` and `@mapsight/ui`, keeping existing APIs backwards compatible and browser/React-Native safe with zero `node:*` runtime imports. Concurrent SSR hosts invoking imperative APIs (`registerTranslations`, `translate`, `siteConfig`, `addFilterFunction`) across `await` boundaries (such as async plugin hooks) should install an `AsyncLocalStorage`-backed resolver via `setMapsightRuntimeScopeResolver` in addition to passing `runtimeScope`.
