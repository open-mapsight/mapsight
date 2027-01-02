# Decision 006: SSR and hydration for embed hosts

**Status:** Partially adopted (hydration contract and Node 24 sidecar `@mapsight/ssr-sidecar` implemented in beta;
**framework-native SSR adapters and alternative runtimes remain open**)

**Date:** 2026-06-13 (reconciled against implementation)

## Context

Communicative maps on CMS pages benefit from **first meaningful paint** with list/map HTML, then client interactivity
without losing GIS state.

**What exists in the monorepo:**

- Client hydration: `browserEmbed` reads `data-dehydrated-state` from the container when `reHydratedState` is not
  passed explicitly ([`packages/ui/src/js/embed/browser.ts`](../../../packages/ui/src/js/embed/browser.ts))
- Server embed helpers: `nodeEmbed` (`render()`, `renderAsync()`, `getDehydratedState()`, `emitFragment()`) with
  snapshot deletion markers, loading-state sanitization, and opt-in `compactFeatureSourceIndexes`
  ([`packages/ui/src/js/embed/node.ts`](../../../packages/ui/src/js/embed/node.ts),
  [`packages/ui/docs/COMPACT_SSR.md`](../../../packages/ui/docs/COMPACT_SSR.md))
- Optional Express-style middleware ([`packages/ui/src/js/server-handler.ts`](../../../packages/ui/src/js/server-handler.ts))
- Generic Node 24 HTTP sidecar: [`@mapsight/ssr-sidecar`](../../../packages/ssr-sidecar/README.md) (published in `beta`
  and `ghcr.io/open-mapsight/ssr-sidecar`), serving `GET /health`, `POST /v1/render`
  (`{ v: 1, html, state, pageMeta, meta }`), `POST /v1/og`, and `POST /purge` against a host-mounted ESM
  `MAPSIGHT_SSR_MODULE`
- Commit lifecycle & hydration guides: [Decision 013](013-ui-renderer-commit-lifecycle.md),
  [SSR and state hydration](../../integration/SSR_HYDRATION.md), and
  [UI hydration audit](../../../packages/ui/docs/HYDRATION_AUDIT.md)

**What worked in production (reference deployment):**

A **PHP CMS controller** pattern:

1. POST embed options (preset, state, request URI) to a **small Node SSR service** (short timeout, size cap).
2. On success — inject returned **HTML shell** + **`reHydratedState`** into the page; client preset bootstraps on
   `DOMContentLoaded`.
3. On failure or timeout — **graceful fallback**: same embed markup and client-only bootstrap with inline JSON options (
   SSR inactive comment in HTML). Page still works; no hard dependency on SSR uptime.

This pattern predates current framework conventions and **should not be “Accepted” as the final architecture** until we
evaluate modern alternatives.

**Also evolving:** Next.js, React Router (framework mode), TanStack Start, and similar **full-stack React** models offer
different hydration stories than POST-to-Node-microservice.

**Open:** server runtime (**Node vs Bun**), whether SSR stays a sidecar service vs framework-integrated, and how
Infosite/TYPO3 hosts wire it when CMS integration packages open-source.

## Decision

### Direction (current phase)

1. **Hydration contract stays** — server emits HTML + serializable GIS state; client `browserEmbed`
   rehydrates ([Principles](../PRINCIPLES.md)).
2. **Graceful degradation is required** — CMS pages must work when the SSR service is down (proven in reference PHP
   controller).
3. **Maintainer CMS path implemented as Node 24 sidecar** — [`@mapsight/ssr-sidecar`](../../../packages/ssr-sidecar/README.md)
   standardizes the PHP → Node HTTP contract (`POST /v1/render`, `POST /v1/og`, `POST /purge`, `GET /health`) with a
   host-mounted `render.js`, while leaving other host patterns open:
    - CMS sidecar: PHP → `POST /v1/render` → `@mapsight/ssr-sidecar` (implemented in beta)
    - Framework: Next.js / React Router / TanStack Start SSR routes (still under evaluation)
    - SPA-only: client embed only (acceptable for some hosts)
4. **Do not require SSR** for all integrations; contract and integration details are maintained in
   [integration/SSR_HYDRATION.md](../../integration/SSR_HYDRATION.md).

### Still open

- Framework-native SSR adapters (Next.js App Router, React Router framework mode, TanStack Start) vs sidecar reuse
- Alternative server runtimes beyond Node 24 (e.g. Bun)
- Uniform render adapter across CMS PHP and React framework hosts
- Request-local `siteConfig` and i18n state (currently shared module state, requiring serialized rendering per process)

## Consequences

### Positive

- Reference pattern already validated with fallback
- Monorepo hooks (`data-dehydrated-state`, node embed) remain useful regardless of host framework
- MPA transitions still use declarative JSON + `mergeAll` / `resetMapsightCore`

### Negative / trade-offs

- Two eras of docs until modern path is chosen — avoid over-documenting the sidecar as the only way
- Framework SSR may duplicate sidecar logic unless unified render API is extracted
- Dehydrated payloads must stay size-bounded — large GeoJSON may lazy-load after shell hydrate

## Alternatives considered

| Option                             | Notes                                                    |
| ---------------------------------- | -------------------------------------------------------- |
| **PHP → Node sidecar (reference)** | Works today with fallback; ops overhead (second process) |
| **Next.js / TanStack Start SSR**   | Modern DX; may not fit all CMS hosts                     |
| **React Router SSR**               | Middle ground for SPA-first municipal sites              |
| **Client-only embed always**       | Simplest ops; slower first paint                         |
| **iframe-only isolation**          | Breaks host-native UX and MPA transition story           |

## References

- [`packages/ui/src/js/embed/browser.ts`](../../../packages/ui/src/js/embed/browser.ts)
- [`packages/ui/src/js/embed/node.ts`](../../../packages/ui/src/js/embed/node.ts)
- [`packages/ui/src/js/server-handler.ts`](../../../packages/ui/src/js/server-handler.ts)
- [`packages/ssr-sidecar/README.md`](../../../packages/ssr-sidecar/README.md) — Node 24 HTTP sidecar (`beta`)
- [`starters/mapsight-next-starter`](../../../starters/mapsight-next-starter) — Next host copy-out template (evaluate,
  not mandate)
- [Decision 013 — UI renderer commit lifecycle](013-ui-renderer-commit-lifecycle.md)
- [integration/SSR_HYDRATION.md](../../integration/SSR_HYDRATION.md)
