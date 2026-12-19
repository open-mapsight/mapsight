---
"@mapsight/core": minor
---

Add calibrated Chromium/V8 L0 heap estimation (`analyzeFeatureSourceBytes`, updated `estimateFeatureSourceBytes`), a cycle-safe transitive protection graph (`computeProtectedSources`, `collectProtectedSourcesFromState`), and opt-in GDSF/LRU eviction planning with 80% hysteresis and overflow safety (`planGdsfEviction`, `createGdsfEvictionPlanner`, `BudgetAwareMemoryFeatureSourceCache.evictWithBudget` on `createMemoryFeatureSourceCache()`; `MemoryFeatureSourceCache` is unchanged).
