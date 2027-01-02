# Feature Source Tiered Cache and Eviction

`@mapsight/core/lib/feature-sources/tiered-cache` provides an **opt-in** multi-tier cache and eviction layer for feature sources.

- **Default off:** Without importing and configuring `createTieredFeatureSourceCache`, Mapsight keeps its existing unbounded Redux behavior and incurs zero extra bundle or runtime overhead.
- **Dedicated subpath:** Exported via `@mapsight/core/lib/feature-sources/tiered-cache` so consumers that do not enable tiered eviction do not pay parse or bundle cost.

---

## Tier Hierarchy

| Tier                    | Backing store                                        | Purpose                                                                                                                                   |
| ----------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Hot (L0)**            | Redux store working set (`FeatureSourcesController`) | Active and visible feature sources with calibrated V8 byte budgeting, hysteresis (`80%` default), and deterministic LRU or GDSF eviction. |
| **Warm Memory (L1)**    | Bounded off-Redux `Map`                              | Fast in-process rehydration for recently demoted sources without triggering Redux index serialization or HTTP fetches.                    |
| **Warm IndexedDB (L2)** | Optional IndexedDB object store                      | Opt-in persistent browser tier for overflow spilled from warm memory (or write-through persistence across reloads).                       |
| **Cold (L3)**           | Origin HTTP (`xhr-json`)                             | Single-flight coalesced HTTP rehydration with per-waiter `AbortSignal` isolation and `ETag` / `Last-Modified` / TTL revalidation.         |

### Demotion and Promotion Flow

1. **Hot -> Warm Memory -> Warm IndexedDB -> Cold:** When estimated hot bytes exceed `hot.maxBytes`, unprotected sources are evicted down to `Math.floor(hot.maxBytes * hysteresisRatio)` (`0.8` default). Before dispatching `evictFeatureSourceData`, the manager persists the payload to warm memory (write-before-evict) and re-checks protection so a source that became active during an async write is never dropped. Overflow from warm memory spills into IndexedDB when enabled.
2. **Warm / Cold -> Hot:** Reloading a demoted source (via `tieredCache.load(id)` or standard `store.dispatch(load(controllerName, id))` when wired as `extraArgument.featureSourceCache`) checks warm memory, then IndexedDB (promoting hits back to memory and Redux), and finally cold HTTP.

---

## Active-Source Protection Graph

Before planning any hot eviction, `collectProtectedFeatureSources` computes a cycle-safe transitive protection set. Protected sources are strictly non-evictable—even if protected sources alone exceed `hot.maxBytes` (`protectedOverflow: true`).

A feature source is protected when any of the following holds:

- **Visible map layer:** Listed in `map.visibleLayers` or configured with `layer.options.visible === true` (prevents mid-render eviction before OpenLayers posts `postrender`).
- **Selected / highlighted feature:** Referenced by any active selection in `featureSelections`.
- **Active feature list:** Bound to `list.featureSource` while `list.visible !== false`.
- **In-flight load:** Currently loading (`source.isLoading === true`).
- **Unsaved local edits:** Modified locally (`hasFeatureSourceLocalEdits(source)`), also guarded inside the `EVICT_FEATURE_SOURCE_DATA` reducer unless `{force: true}` is passed.
- **Explicit pins:** Pinned via `cache.pin(sourceId, token?)` (ref-counted per token; returns an idempotent release function).
- **Custom host hook:** Returned by `hot.getProtectedSourceIds(state, controllerName)`.
- **Transitive closure:** Members of any protected `combined` source and any declared `hot.dependencies` (cycle-safe BFS).

---

## Quick Start

```ts
import {createMapsightStore} from "@mapsight/core";
import {FeatureSourcesController} from "@mapsight/core/lib/feature-sources/controller";
import {createTieredFeatureSourceCache} from "@mapsight/core/lib/feature-sources/tiered-cache";

const tieredCache = createTieredFeatureSourceCache({
	hot: {
		maxBytes: 4 * 1024 * 1024, // 4 MiB Redux working set
		hysteresisRatio: 0.8,
		evictionPolicy: "gdsf", // "lru" (default) or "gdsf"
		autoDemoteOnLoad: true,
		autoPromoteOnVisible: false, // opt-in automatic reload when a hidden layer becomes visible
	},
	memory: {
		enabled: true,
		maxBytes: 12 * 1024 * 1024,
	},
	idb: {
		enabled: true, // opt-in; SSR-safe no-op outside browsers
		maxBytes: 40 * 1024 * 1024,
		writePolicy: "spill", // "spill" (default) or "write-through"
	},
	cold: {
		revision: "2027-01-02",
		ttl: {minMs: 10_000, defaultMs: 300_000, maxMs: 3_600_000},
		shouldRevalidate: (_entry, {freshness}) => freshness,
	},
	onMetrics(metrics, event) {
		// Optional telemetry sink
	},
});

const store = createMapsightStore(
	{featureSources: new FeatureSourcesController("featureSources")},
	{},
	initialState,
	undefined,
	{extraArgument: {featureSourceCache: tieredCache}},
);

const detach = tieredCache.attachToStore(store);

// Pin a source explicitly (ref-counted):
const unpin = tieredCache.pin("critical-pois", "details-panel");
// Later:
unpin();

// Load with AbortSignal isolation across coalesced concurrent callers:
const controller = new AbortController();
const {data, tier} = await tieredCache.load("parks", {
	signal: controller.signal,
});

// Explicit cache invalidation / purge / clear:
await tieredCache.invalidate("parks");
await tieredCache.purge(["/data/parks.geojson"], {evictHot: true});
await tieredCache.clear({evictHot: true});

// Cleanup on teardown:
detach();
await tieredCache.dispose();
```

`TieredFeatureSourceCache` implements `@mapsight/core`'s `FeatureSourceCache` contract, so it can also be passed directly via `createOptions.featureSourceCache` in `@mapsight/ui` and `@mapsight/ui-headless`.

---

## Byte Estimation

`estimateTieredFeatureSourceBytes` applies the empirical V8 L0 retained-heap calibration from [Feature-source V8 heap calibration and eviction design notes](development/FEATURE_SOURCE_EVICTION_AND_HEAP.md):

- Geometry-class base multipliers (`point: 1.01×`, `line: 1.41×`, `collection: 1.141×`, fallback `1.2×`).
- Two-byte non-Latin-1 string overhead (`+1.01 B/char`) scanned only over `feature.id` and `feature.properties` (skipping numeric `geometry.coordinates` arrays).
- `WeakMap` memoization keyed by immutable `FeatureSourceData` reference so repeated hot-budget checks across unchanged sources are `O(1)`.
- Overridable via `estimateBytes` in `createTieredFeatureSourceCache`.

---

## SSR, Private Browsing, Quota, and Corruption Safety

The IndexedDB warm tier (`createIndexedDbFeatureSourceCache`) never throws on environment or storage failures:

- **SSR / non-browser (`typeof indexedDB === "undefined"`):** Degrades immediately to a silent no-op and records an `idbFallbacks` telemetry event (`reason: "unavailable"`).
- **Private browsing / blocked open (`SecurityError`, `InvalidStateError`, `onblocked`):** Latches degraded mode for the session without retrying on every request (`reason: "private-browsing" | "error"`).
- **Quota exhaustion (`QuotaExceededError`):** Evicts oldest entries via LRU and retries the write once; if still over quota, drops the write cleanly while keeping the load successful.
- **Corrupted records:** Validates schema version, timestamps, and GeoJSON shape on read; malformed records are self-healed (deleted), counted in `corruptedEntriesDropped`, and fall through transparently to cold HTTP rehydration.

---

## Telemetry and Metrics

`tieredCache.getMetrics()` returns a live snapshot (and `onEvent` / `onMetrics` / `subscribe()` stream events with error isolation):

- `hits`: `{hot, memory, idb, total}`
- `misses`: cold HTTP fetches
- `revalidations`: `{notModified, refreshed, staleWhileRevalidate, staleIfError}`
- `demotions`: `{hotToMemory, hotToIdb, memoryToIdb, hotToCold, total}`
- `promotions`: `{memoryToHot, idbToMemory, idbToHot, coldToHot, total}`
- `evictions`: `{hot, memory, idb, total}`
- `coalescedFlights`, `abortedRequests`, `idbFallbacks`, `corruptedEntriesDropped`
- `estimatedBytes`: `{hot, hotPeak, memory, idb}`

---

## Synthetic Mobile-Scale Benchmark

Measured via `packages/core/src/js/lib/feature-sources/tiered-cache/__tests__/tiered-cache.benchmark.test.ts` with 24 synthetic GeoJSON sources (~3.30 MB total calibrated L0 heap, 3 visible active layers, 15 ms simulated mobile RTT):

| Configuration                                                    | Settled Hot Redux Bytes | Hot Reduction | Hot Peak Bytes | Reload Latency (Simulated 15 ms RTT)                                                   |
| ---------------------------------------------------------------- | ----------------------: | ------------: | -------------: | -------------------------------------------------------------------------------------- |
| Default OFF (unbounded Redux)                                    |                 3.30 MB |             — |        3.30 MB | 35.4 ms avg cold load (24 HTTP fetches)                                                |
| Tiered Cache ON (`hot: 0.95 MB`, `memory: 1.40 MB`, `idb: 8 MB`) |                 0.70 MB |    **−78.9%** |        1.09 MB | 7.4 ms warm memory / 22.7 ms warm IDB (0 extra HTTP fetches; 0 active-layer evictions) |

---

## Related

- [Feature source cache and HTTP validators](integration/FEATURE_SOURCES.md)
- [Feature-source load ownership](integration/FEATURE_SOURCE_LOAD_LIFECYCLE.md)
- [Feature-source V8 heap calibration and eviction design notes](development/FEATURE_SOURCE_EVICTION_AND_HEAP.md)
