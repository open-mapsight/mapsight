# Feature-source V8 heap calibration and eviction design notes

Status: empirical calibration and offline simulation notes informing future browser-side L0/L1 memory budgeting. No runtime eviction behavior in `@mapsight/core` is enabled by this document.

---

## Context and existing seams

`@mapsight/core` exposes an opt-in document cache interface (`FeatureSourceCache` in `packages/core/src/js/lib/feature-sources/cache/types.ts`) with `estimateTotalBytes()` and `evictLRU(targetBytes)`, and a default estimator (`estimateFeatureSourceBytes` in `packages/core/src/js/lib/feature-sources/cache/estimate-bytes.ts`) that estimates retained L0 bytes as `Math.round(JSON.stringify(data).length * 1.2)`.

Two questions determine whether browser-side feature-source eviction helps or hurts on constrained devices:

1. How closely does `JSON.stringify(data).length × 1.2` track actual V8 retained heap for parsed GeoJSON documents and derived indexes?
2. When a browser session crosses a memory cap, which eviction policy, hysteresis threshold, and protection rules minimize user-visible reload latency without dropping active data?

---

## Retained V8 heap calibration

### Measurement setup

Controlled measurements were run in headless Chromium (V8) over loopback using CDP `Runtime.getHeapUsage` after forced garbage collection (median of 5 runs per payload) across a corpus of 24 real-world GeoJSON payloads (~13.75 MB raw JSON total; 18 documents with at least 20,000 JSON characters used for confident regression fits).

Each payload was measured across distinct retention stages:

- **L0 retained heap:** parsed GeoJSON object graph plus derived `ids[]` and `featuresById` lookup index (what Redux L0 eviction frees).
- **OpenLayers-like wrapper overhead:** approximate `Feature` / `Geometry` wrappers with projected flat coordinates, measured on top of L0.
- **Multi-document scenarios:** multiple payloads retained simultaneously in one page to check whether single-document estimates add cleanly.

All ratios below are normalized against `JSON.stringify(data).length`, the same base used by `estimateFeatureSourceBytes`.

### Why flat `1.2×` misestimates in both directions

Measured L0 heap per JSON character varied substantially by geometry class, and even more strongly by **V8 string width**:

| Geometry class     | L0 heap / JSON char (weighted) | Observed range | OpenLayers-like wrapper overhead |
| ------------------ | -----------------------------: | -------------: | -------------------------------: |
| Point              |                         1.049× |    0.96×–1.88× |                     +0.16 B/char |
| Collection (mixed) |                         1.132× |    1.13×–1.15× |                     +0.47 B/char |
| Line               |                         1.459× |    1.17×–1.65× |                     +0.90 B/char |

Geometry alone does not explain the spread inside point datasets (`0.96×` to `1.88×`). The primary driver is how V8 encodes strings: Latin-1 strings take 1 byte per character, whereas any string containing a non-Latin-1 code point (such as typographic punctuation, emoji, or characters outside U+0000–U+00FF) is stored as a two-byte string at 2 bytes per character.

Fitting L0 heap per JSON character across the 18 confident payloads yields a simple additive model:

```text
heapL0 / jsonLength ≈ classBase[class] + 1.01 × (twoByteStringChars / jsonLength)
```

where `classBase` is `1.010` for point, `1.410` for line, and `1.141` for mixed collections, and characters residing in two-byte V8 strings add approximately **`+1.01 B/char`** (`1.013 B/char` OLS slope). A point dataset with ~96% of its string characters in two-byte strings retained `1.88×` JSON length, while a predominantly Latin-1 point dataset retained `0.96×`.

### Estimator accuracy

Over the 18 confident documents (≥ 20,000 JSON characters):

| Estimator                              |  MAPE | Byte-weighted error |
| -------------------------------------- | ----: | ------------------: |
| Geometry class + two-byte string model |  3.8% |                2.2% |
| Geometry class only                    | 11.5% |                7.8% |
| Flat `1.2×`                            | 17.1% |               18.2% |

Retaining multiple documents in the same page shows the same behavior and highlights why geometry-class multipliers without string width are insufficient:

| Multi-document page scenario                  | Measured L0 | Flat `1.2×` error | Class-only error | Class + two-byte model error |
| --------------------------------------------- | ----------: | ----------------: | ---------------: | ---------------------------: |
| Light text-rich POI set (5 point docs)        |     1.26 MB |            −22.5% |           −32.2% |                        +1.4% |
| Heavy multi-module set (8 mixed/line/pt docs) |    10.65 MB |            +16.1% |            +4.1% |                        +1.9% |

For text-rich point datasets containing two-byte characters, class-only multipliers under-report retained heap even more severely (`−32.2%`) than flat `1.2×` (`−22.5%`). Including two-byte string character count brings both scenarios within `2%` of measured V8 heap.

### Parse throughput and impact on eviction decisions

Measured `JSON.parse` throughput on the desktop test host averaged ~`264 MB/s`.

Estimator bias directly alters eviction behavior near a budget cap. In a 10 MB stress-thrash simulation, flat `1.2×` overestimated the peak hot set at `10.93 MB`, causing plain LRU to perform 33 evictions, 29 reloads, and `2.78 s` of modeled reload latency — whereas the calibrated heap estimate peaked at `9.56 MB` (`0` evictions required). Across 270 paired flat-vs-calibrated replay cells, 48 cells evicted different documents or triggered eviction at different steps.

---

## Eviction policy, hysteresis, and tiers

### Replay matrix

A deterministic discrete-event simulator replayed 540 configurations: 6 session workloads (commuter, general browsing, power multi-module exploration, tight-budget mobile walk, stress thrash, and deep-link arrival) × 5 policies × 3 caps (`10 MB`, `14 MB`, `25 MB`) × 3 hysteresis levels (`70%`, `80%`, `90%`) × 2 byte-estimation modes (flat `1.2×` and Chromium-calibrated).

Key mechanics shared across every policy:

- **Trigger and hysteresis:** budget is checked on load completion; eviction triggers only when hot bytes are strictly above `cap`, and evicts unprotected entries down to `floor(cap × h)`.
- **Residency tiers:** cacheable documents demote from hot L0 to warm L1 (such as IndexedDB); live or uncacheable sources drop from hot L0 to cold; warm-tier caps drop oldest warm entries separately.
- **Document granularity:** core keys the cache by URL, so multiple source aliases pointing to the same URL share one document entry.

### Policy comparison

Typical single-purpose navigation sessions stayed far below 10 MB (`2.6–4.1 MB` peak). Eviction pressure occurred only during multi-module exploration and thrashing workloads under tight mobile budgets.

Summed across all 6 sessions at a `10 MB` cap with `80%` hysteresis (flat `1.2×` estimator, where the budget is actively stressed):

| Policy                | Evictions | Reloads | Modeled reload latency |
| --------------------- | --------: | ------: | ---------------------: |
| Size-aware LRU (GDSF) |        13 |       8 |                 0.81 s |
| LFU                   |        32 |      19 |                 1.53 s |
| Module-sticky LRU     |        41 |      28 |                 2.76 s |
| LRU                   |        50 |      35 |                 3.15 s |

**Greedy-Dual-Size-Frequency (GDSF)** scores each unprotected hot entry on access as:

```text
H = L + (frequency × reloadCost) / sizeMB
```

evicting the lowest `H` first and advancing the inflation factor `L` to the evicted entry's score so stale high-frequency entries age out. Compared with plain LRU, GDSF evicts large, low-reuse documents first and keeps smaller, frequently revisited datasets resident. That cuts modeled reload latency by roughly three-quarters (`0.81 s` vs `3.15 s`) at the trade-off of slightly higher average resident memory (summed per-session mean hot bytes `28.2 MB` vs `26.3 MB` for LRU).

### Hysteresis (`80%`)

Evicting to `floor(cap × 0.80)` avoids oscillating right at the cap boundary:

- Raising hysteresis from `80%` to `90%` increased LRU trigger frequency on the stress-thrash workload from `8` triggers to `14`, and thrash misses from `22` to `29`.
- Lowering hysteresis from `80%` to `70%` produced identical results to `80%` for LRU while freeing more headroom than necessary.
- At `80%`, back-to-back eviction triggers dropped to `0`.

---

## Transitive protection graph

Any browser-side eviction planner must compute a **protected set** before ranking candidates and treat protected documents as strictly non-evictable.

A feature source (and therefore its backing URL-keyed document) is protected whenever any of the following holds:

| Reason            | Meaning                                                                        |
| ----------------- | ------------------------------------------------------------------------------ |
| `selected`        | Referenced by an active feature selection (`select`, `highlight`, `preselect`) |
| `deep-link`       | Referenced by an active feature deep link or permalink target                  |
| `visible`         | Bound to a currently visible map layer                                         |
| `listed`          | Bound to the active feature list                                               |
| `tag-filter`      | Required by an active tag/filter controller                                    |
| `combined-member` | Member of a protected `combined` feature source (propagated transitively)      |
| `dependency`      | Transitive dependency of another protected source                              |
| `module-keep`     | Kept resident by an active host module policy, when configured                 |
| `loading`         | Has an in-flight load request                                                  |
| `edited`          | Holds unsaved local edits (`hasFeatureSourceLocalEdits`)                       |
| `pinned`          | Explicitly pinned by host code                                                 |

Two invariants are essential:

1. **Transitive closure:** protection flows recursively through `combined` source membership and declared dependencies before mapping source ids onto URL-keyed documents.
2. **Overflow safety:** if protected documents alone exceed `cap`, the planner evicts only unprotected documents and stops without dropping any protected entry (verified with zero violations across all 540 matrix runs and 1,500+ randomized fuzz states, including forced-overflow cases).

---

## Limits and caveats

- **Single engine baseline:** V8 heap numbers come from one Chromium/V8 build on Linux; sub-20,000-character payloads have noisy ratios and should fall back to class or default multipliers.
- **Approximate wrapper measurement:** OpenLayers wrapper overhead reflects lightweight approximations of OpenLayers `Feature` / `Geometry` structures rather than a full live map renderer with style caches and canvas buffers.
- **Modeled latency:** reload latency combines RTT, compressed transfer, measured desktop `JSON.parse` throughput (scaled `÷4` for simulated mobile CPU), and warm-tier read cost rather than physical-device traces.
- **Transient peak bytes:** because budget checks run on load completion, peak resident bytes temporarily include the incoming document before eviction runs. Telemetry should report transient peak separately from settled hot bytes.
- **Not yet wired into `@mapsight/core`:** `createMemoryFeatureSourceCache()` currently implements `evictLRU(targetBytes)` without automatic L0 Redux eviction or protection-graph integration.

---

## Related

- [Feature source cache and HTTP validators](../integration/FEATURE_SOURCES.md)
- [Feature-source load ownership](../integration/FEATURE_SOURCE_LOAD_LIFECYCLE.md)
- [Intent-driven preparation](../integration/PRELOADING.md)
- [Combined-source observation](COMBINED_SOURCE_OBSERVATION.md)
