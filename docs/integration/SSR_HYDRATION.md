# SSR and state hydration

Communicative maps on CMS pages should show list and map markup before JavaScript executes, then preserve GIS state when
the client bundle loads.

The hydration **contract** is stable, and the PHP → Node 24 sidecar
([`@mapsight/ssr-sidecar`](../../packages/ssr-sidecar/README.md)) is published in beta. Framework-native SSR adapters
(Next.js, React Router, TanStack Start) remain open —
see [Decision 006](../architecture/decisions/006-ssr-state-hydration-goal.md).

---

## Hydration contract

Server (or build-time SSR) emits:

1. **HTML shell** — container markup the client will hydrate into
2. **Serializable GIS state** — JSON placed on the container as `data-dehydrated-state` (attribute name configurable)

Client [`browserEmbed`](../../packages/ui/src/js/embed/browser.ts) reads the attribute when `reHydratedState` is not
passed explicitly, merges into create options, and runs the initial render.

Complete snapshots from `nodeEmbed` include metadata for keys deleted from the server's initial state.
The client applies those deletions before it starts controllers or captures React's hydration snapshot.
Feature arrays present in a complete snapshot replace the corresponding base arrays before lookup indexes are rebuilt.
Unmarked payloads merge as partial overlays and preserve base config keys omitted from the payload.

In-flight work does not survive the process boundary. The snapshot tells the
client with `isLoading: true` which feature sources the server did not finish.
The first client render shows them as loading, like the server's HTML. The
client then loads those without data itself. Unfinished text requests, such as
feature details, are cleared from the snapshot.

```html
<div
	id="mapsight-embed-1"
	data-dehydrated-state='{"mapsightCore":{…},"app":{…}}'
></div>
```

Large GeoJSON payloads may **lazy-load after shell hydrate** — keep dehydrated state size-bounded.

For data that must be present during SSR, `nodeEmbed({…, compactFeatureSourceIndexes: true})`
can omit the derived source indexes from wire JSON. Core restores them before React receives
its hydration snapshot; the live store stays indexed. The full format remains the default.
See [Compact feature-source SSR indexes](../../packages/ui/docs/COMPACT_SSR.md) for
compatibility, retained combined data, and host validation.

Heading placement is also part of the render contract. Supply identical `future.v8_automaticHeadings` and
`headings` create options on both sides; `data-dehydrated-state` does not serialize them. Each instance resolves
native tags from its own context without inspecting the host DOM or viewport. See [Heading hierarchy](../../packages/ui/docs/HEADINGS.md).

---

## Renderer commit lifecycle

`hydrateRoot()` and `root.render()` schedule React work. Returning from either call does **not** mean the initial
DOM has committed. Viewport, local-storage, deep-link, and geolocation `afterRender` plugins must wait for that commit.
The default browser renderer and declarative `<Instance>` handle this automatically.

Custom asynchronous renderers opt in with `props.deferCommit()` **during the renderer call**, before scheduling React.
It returns an idempotent commit callback. Pass that callback to `AppContext.onCommit`, which invokes it from a passive
effect after commit:

```tsx
import {createRoot, hydrateRoot} from "react-dom/client";

import App from "@mapsight/ui/components/app";
import AppContext from "@mapsight/ui/components/helping/app-context";
import type {MapsightUiRenderer} from "@mapsight/ui/types";

const renderer: MapsightUiRenderer = (container, props, hydrate) => {
	if (!container) return;
	const onCommit = props.deferCommit?.();
	const app = (
		<AppContext {...props} onCommit={onCommit}>
			<App />
		</AppContext>
	);
	if (hydrate) {
		hydrateRoot(container, app);
	} else {
		createRoot(container).render(app);
	}
};
```

This example schedules one initial render. A renderer supporting later `context.render()` calls must retain and reuse
its React root. The default renderer coalesces additional calls until the first commit. Do not call `root.render()` immediately after `hydrateRoot()`; that can interrupt hydration. Avoid
replacing a pending initial tree before it commits.

- Calling `deferCommit()` delays `context.hasRendered = true` and `afterRender` until the returned callback runs.
  Repeated signals (including StrictMode effect replay) are ignored. A superseded render's signal is ignored.
- The renderer's return value still becomes `context.renderRef` and is returned by `render()`.
- `renderAsync()` waits for `beforeRender` plugins, then schedules the renderer; it does **not** await React commit.
- The list-source await plugin waits only for configured sources that can produce a load completion. An absent default list source or a settled failure cannot block map-only, point-input, or static-map rendering. Configured list/combined data is still loaded for first paint, including when the list shell is disabled; an explicit forced refresh can retry failed sources.
- Existing renderers that do not call `deferCommit()` retain synchronous completion on return. This is appropriate for
  `renderToString` and legacy synchronous DOM renderers. Existing asynchronous custom renderers must adopt the callback
  contract to defer plugins correctly.
- A failed or abandoned deferred render must not signal commit. No timer or animation frame substitutes for commit.

`props.serverState` contains the initial rehydrated store snapshot, captured before `afterCreate` plugins, resumed
requests, or host dispatches can update the live store. Spread these props onto `AppContext`; it passes `serverState`
to React-Redux. Keep it for the lifetime of that hydrated tree so even later-hydrating Suspense descendants read the
SSR snapshot first. Normal client updates use the live store after hydration. A custom Redux provider must explicitly
pass `serverState={props.serverState}` and signal commit from an effect in the committed subtree.

The signal covers the subtree containing that effect. For a host that suspends the main app, place the commit signal
inside the relevant Suspense boundary if plugins require that subtree to be ready. Hosts still own their router/query
SSR bootstrap, matching server/client JSX shape (including optional siblings), `identifierPrefix`, and any CMS scripts
that mutate the server DOM. Enhance SSR rich-HTML islands only after their hydration has committed.

`<Instance>` uses the same lifecycle and runs `beforeRender` / `afterRender` plugins. Without an explicit
`reHydratedState`, it uses the shared base config and UI options as its initial snapshot on both sides; browser view
and preference detection happens after commit. Hosts with server-loaded state must pass that same snapshot to the
client.

### Deterministic initial rendering

Choose the same `lang`, translation catalogs, component overrides, image URLs, and data on server and client. The
implicit UI language is always `de`; it no longer reads the browser document's `lang` attribute. Set `createOptions.lang`
with the default language plugin, or call `setDocumentLanguage()` on both sides before rendering. Translation catalogs
and site config are shared by the whole process unless a request has
[its own runtime scope](#several-requests-at-the-same-time).

Browser capability UI (native share), dialog portals, icon cache results, and viewport-dependent
bottom-sheet snaps activate after hydration. Explicit bottom-sheet snap arrays must match on both sides; snap factories
run after commit. Measurements and tag sorting use the configured UI locale. Pass time-filter values as a date
(`2026-06-01`) or as a date-time with `Z` or an offset (`2026-06-01T00:30:00+02:00`). The filter shows their UTC
calendar date, so that every server and browser shows the same day. Without a zone, a date-time is read as local time,
which can be a different day on the server than in the browser; development builds warn about it.

The render-path audit and regression coverage are recorded in
[the UI hydration audit](../../packages/ui/docs/HYDRATION_AUDIT.md).

### Several requests at the same time

Language, translations, site config (`baseUrl`, `imagesUrl` and the search settings) and filter functions are shared by
the whole process by default. A server that renders different languages or sites at the same time gives each request its
own runtime scope:

```ts
import {AsyncLocalStorage} from "node:async_hooks";

import nodeEmbed from "@mapsight/ui/embed/node";
import {
	type MapsightRuntimeScope,
	createMapsightRuntimeScope,
	setMapsightRuntimeScopeResolver,
} from "@mapsight/ui/runtime";

const requests = new AsyncLocalStorage<MapsightRuntimeScope>();
setMapsightRuntimeScopeResolver(() => requests.getStore()); // once per process

export function renderEmbed(
	lang: string,
	{createOptions, ...options}: Parameters<typeof nodeEmbed>[0],
) {
	const runtimeScope = createMapsightRuntimeScope({language: lang});
	return requests.run(runtimeScope, () =>
		nodeEmbed({
			...options,
			createOptions: {...createOptions, lang, runtimeScope},
		}),
	);
}
```

`createOptions.runtimeScope` covers the setup, the plugins and the React tree. The `AsyncLocalStorage` part is needed
for code that runs after an `await`, such as an asynchronous `beforeRender` plugin that calls `translate()`. The
OpenLayers definitions that the `olProxy` plugin registers stay shared by the whole process.

### What a server render loads

With `renderAsync()` and the default server plugins, the server also loads the details of the feature that the page
address names (`?feature=…`), so that they are part of the page. The address of the details (`detailsUrl`) comes from
the feature data. The server therefore only loads details from the origin of `createOptions.baseUrl`. List other origins
in `createOptions.detailsUrlOrigins`:

```ts
import nodeEmbed from "@mapsight/ui/embed/node";
import createDefaultServerPlugins from "@mapsight/ui/plugins/server-defaults";

const embed = nodeEmbed({
	styleFunction,
	baseMapsightConfig,
	createOptions: {
		baseUrl: "https://www.example.org",
		detailsUrlOrigins: ["https://data.example.org"],
		plugins: createDefaultServerPlugins(),
	},
});
await embed.renderAsync({requestUrlSearch: "?feature=town-hall"});
```

| Limit         | Value                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| **Origin**    | Scheme, host and port have to match. Wildcards and paths are not supported                               |
| **Redirects** | At most 5, and each target has to be allowed too                                                         |
| **Size**      | 1 MB after decompression                                                                                 |
| **Time**      | 10 seconds for the complete answer                                                                       |
| **Address**   | Starts with `https://`, `http://` or `/`. The server puts `baseUrl` before addresses that start with `/` |

If a limit applies, the page renders without the details, and the browser loads them after hydration. The browser has
none of these limits, but another origin has to allow the request with CORS headers. The server logs each reason and
origin once.

If you control the data of all feature sources, `dangerouslyAllowAnyDetailsUrlOrigin: true` allows every origin,
including internal ones. The other limits stay.

The limits apply if there is no `window`, and always in `nodeEmbed`. If your server simulates `window` and calls
`create()` itself, pass `true` as the last argument.

The addresses of feature sources come from your config, so they have no such limits, and the server follows their
redirects. If others run these services, also limit the outgoing connections of the render process in your network.

### How long `renderAsync()` waits

The two plugins that wait for data stop after 60 seconds. The page then renders with the data that is there, and the
browser loads the rest after hydration, including the list source if the list is hidden. Set `awaitTimeoutMs` on both to
fit the timeout of your CMS or proxy. `0` waits without a limit:

```ts
const awaitTimeoutMs = 2000;

createDefaultServerPlugins({
	renderAwaitListFeatureSourcesLoaded: {awaitTimeoutMs},
	renderAwaitFeatureDetailsLoaded: {awaitTimeoutMs},
});
```

When `renderAsync()` ends, the server aborts a running request for details and starts no new one until the next render.
Requests for feature sources continue. Call `emitFragment()` or `getDehydratedState()` directly after `renderAsync()`,
because a source that answers later changes the state, which then no longer matches the HTML.

On the server, a feature source with `doRefresh` and `timer` loads once and does not refresh, also if the server
simulates a `window`. If you call `create()` instead of `nodeEmbed()` there, pass `true` as its last argument,
`isServer`.

Use one embed per page view. If you call `renderAsync()` again while an earlier call still waits, the earlier one stops
waiting and returns the page with the data that is there.

If you cache the HTML fragments, clear the cache when you update Mapsight. The dehydrated state in an old fragment can
differ from what the new version in the browser expects. React then logs a hydration error and renders the page again.

---

## Graceful degradation (required)

Production CMS integrations **must work when SSR is down**:

1. Attempt SSR (e.g. POST options to render service with timeout and size cap).
2. On success — inject shell + dehydrated state; client bootstraps on `DOMContentLoaded`.
3. On failure — emit the **same embed markup** with inline JSON config only; optional HTML comment that SSR was skipped.

Pages must never hard-depend on SSR uptime. This pattern is proven in reference PHP CMS deployments.

---

## Implementation paths under evaluation

| Path                             | Fit                       | Notes                                             |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| **PHP → Node/Bun sidecar**       | Classic CMS hosts         | POST embed options; separate process ops overhead |
| **Next.js / TanStack Start SSR** | Modern React hosts        | See [NEXTJS.md](NEXTJS.md); evaluate per app      |
| **React Router framework SSR**   | SPA-first municipal sites | Middle ground                                     |
| **Client-only embed**            | Simplest ops              | Accept slower first paint — valid for many embeds |

Monorepo entry points today:

- Client: [`packages/ui/src/js/embed/browser.ts`](../../packages/ui/src/js/embed/browser.ts)
- Server: [`packages/ui/src/js/embed/node.ts`](../../packages/ui/src/js/embed/node.ts) —
  `render()` / `renderAsync()` return the HTML shell; `getDehydratedState()` /
  `emitFragment({ id })` build the container fragment with `data-dehydrated-state`
- Optional Express-style middleware: [
  `packages/ui/src/js/server-handler.ts`](../../packages/ui/src/js/server-handler.ts) —
  POST `options` with `styleFunction`, `baseMapsightConfig`, `containerId` →
  `text/html` fragment

Hosts that run Mapsight on the server through the simulated browser environment
(`@mapsight/core/env/ssr-simulated-browser`) need `jsdom` in their own dependencies.

PNG bitmaps are a separate path. [`@mapsight/ol-bitmap`](../../packages/ol-bitmap/README.md)
renders an OpenLayers Canvas-2D map to a PNG in Node (static images, Open Graph
cards, print). It does not emit the HTML shell or `data-dehydrated-state` used
by `browserEmbed`.

**Maintainer CMS path for this phase:** PHP → **Node LTS** sidecar (Decision 006 still
lists Bun/framework alternatives as open for other hosts).

Published process: [`@mapsight/ssr-sidecar`](../../packages/ssr-sidecar/README.md)
and `ghcr.io/open-mapsight/ssr-sidecar`. Public HTTP surface is `GET /health`,
`POST /v1/render` (JSON `{ v: 1, html, state, pageMeta, meta }`),
`POST /v1/og` (the place's Open Graph card as `image/png`, `404` without one;
hosts proxy it from their own public endpoint), and `POST /v1/purge` (also
available as `POST /purge`). There is no `POST /render`. Hosts pull the image
and bind-mount their `render.js`; the image does not bake a host bundle.

The sidecar also provides opt-in process-local feature-source caching
(`MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES`) and opt-in dehydrated-state index
trimming (`MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE=true`, requiring browser
`@mapsight/core` >= 14.3.0); both default to off.

---

## Sidecar integration recipe (PHP CMS)

When using a **PHP → Node/Bun sidecar** (see [CMS_PHP](CMS_PHP.md)), treat SSR as optional acceleration — client-only
`browserEmbed` must remain the fallback.

### Request (CMS → sidecar)

POST JSON (`Content-Type: application/json`) to the sidecar `POST /v1/render` endpoint (localhost or private network):

```json
{
	"v": 1,
	"preset": "simpleMap",
	"options": {
		"containerId": "mapsight-embed-demo",
		"containerClassName": "mapsight-embed",
		"imagesUrl": "/mapsight-assets/img/",
		"featureSourceUrl": "/mapsight-assets/data/demo.geojson",
		"basemapUrl": "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
	}
}
```

The starter [`simpleMap()`](../../starters/mapsight-host-starter/src/presets/simpleMap.ts) preset accepts optional
`imagesUrl`, `featureSourceUrl`, and `basemapUrl`; the sidecar's default stub requires `options.containerId` and also
passes through optional `options.containerClassName`, `options.requestUrl`, `options.pageOrigin`, and `options.ogImage`
for product modules that compute `pageMeta` or Open Graph cards.

Optional correlation/version tokens may be sent either as headers (`X-Request-Id`, `X-Mapsight-Asset-Version`) or in
the JSON body (`requestId`, `assetVersion`; body fields take precedence). Tokens must be 1–128 printable ASCII
characters (`0x21`–`0x7E`, no whitespace).

`@mapsight/ssr-sidecar` enforces a **256 KB** POST body limit (`413 BODY_TOO_LARGE` with `Connection: close`). Pair
that with a client-side **timeout** (2–5 s, kept above the product module's `MAPSIGHT_SSR_AWAIT_TIMEOUT_MS` budget) and
fall back to the client-only snippet on any failure.

Three times belong together, from short to long:

1. `MAPSIGHT_SSR_AWAIT_TIMEOUT_MS`: how long a render waits for data. The sidecar does not read it. Your module passes it
   on as [`awaitTimeoutMs`](#how-long-renderasync-waits).
2. `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`: when the sidecar gives up on the module and answers `504`. The default is
   75 s, longer than `renderAsync()` waits by default, so that visitors get the page without the missing data. It then
   aborts the `signal` that `render()`, `renderEnvelope()` and `renderOgImage()` get in their second argument. Pass the
   signal to your own `fetch()` calls, so that they stop too.
3. The HTTP timeout of the CMS.

### Response (sidecar → CMS)

On success (`200 OK`, `Content-Type: application/json; charset=utf-8`), `POST /v1/render` returns the v1 JSON envelope
(and echoes `X-Request-Id` when a `requestId` was provided):

```json
{
	"v": 1,
	"html": "<div id=\"mapsight-embed-demo\" class=\"mapsight-embed\" data-dehydrated-state=\"{…}\">…</div>",
	"state": {
		"mapsightCore": {},
		"app": {}
	},
	"pageMeta": null,
	"meta": {
		"preset": "simpleMap",
		"renderMs": 12,
		"requestId": "req-1",
		"assetVersion": "2026-10-28"
	}
}
```

- `html` is the container fragment carrying `data-dehydrated-state`; the CMS injects it into the page body.
- `state` is the normalized dehydrated state object extracted from `data-dehydrated-state` in `html` (falling back to
  `{ app: { ssr: "fragment", preset } }` when the attribute is absent or unparseable).
- `pageMeta` is optional and may be `null` even when the mounted `MAPSIGHT_SSR_MODULE` exports `renderEnvelope()` (for
  example, the default stub returns `pageMeta: null`); when populated, it provides
  `{ title, description, canonicalUrl, og: { title, description, url, type, image }, jsonLd }` for host `<head>` tags.
- `meta` reports `renderMs` and echoes `preset`, `requestId`, and `assetVersion` when present.

Errors return JSON (`Content-Type: application/json; charset=utf-8`, echoing a valid `X-Request-Id` header when present):

```json
{
	"v": 1,
	"error": {
		"code": "VALIDATION",
		"message": "options.containerId is required"
	}
}
```

| HTTP status | Error `code`     | Meaning                                                                                       |
| ----------- | ---------------- | --------------------------------------------------------------------------------------------- |
| `400`       | `VALIDATION`     | Invalid JSON, non-object body, invalid `requestId`/`assetVersion` token, or module validation |
| `404`       | `NOT_FOUND`      | `POST /v1/og` when no `renderOgImage()` is exported or no card exists for the request         |
| `413`       | `BODY_TOO_LARGE` | Request body exceeds 256 KB (sent with `Connection: close`)                                   |
| `500`       | `RENDER_FAILED`  | Unhandled render error or empty/missing `html` from `render()`                                |
| `504`       | `RENDER_TIMEOUT` | No result within `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`, or an error with that `ssrCode`            |

Unknown routes (including legacy `POST /render`) return plain-text `404 not found`.

Keep GeoJSON **out of** dehydrated state when possible — load via `featureSources` after hydrate.

### Client boot

Same snippet imports `browserEmbed` — it reads `data-dehydrated-state` automatically ([
`browser.ts`](../../packages/ui/src/js/embed/browser.ts)).

### Security notes

| Topic      | Guidance                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| Network    | Sidecar on loopback or internal VLAN — not public internet                                                   |
| Data       | List the origins of feature details, see [What a server render loads](#what-a-server-render-loads)           |
| Auth       | CMS→sidecar only; no anonymous public POST                                                                   |
| Secrets    | Never serialize API keys into dehydrated state                                                               |
| Rate limit | Per-page-type or per-IP limits on render endpoint                                                            |
| Fallback   | On timeout/error, emit standard client-only snippet ([graceful degradation](#graceful-degradation-required)) |

Monorepo server entry points: [`packages/ui/src/js/embed/node.ts`](../../packages/ui/src/js/embed/node.ts), [
`packages/ui/src/js/server-handler.ts`](../../packages/ui/src/js/server-handler.ts).

### PHP → Node smoke (generic CMS)

A fixture host under [`e2e/php-ssr-smoke/`](../../e2e/php-ssr-smoke/) checks the PHP-to-Node wiring seam
(not a specific host app) using a minimal local `POST /render` HTML-fragment harness (whereas `@mapsight/ssr-sidecar`
serves the JSON envelope on `POST /v1/render`):

1. Node sidecar returns an HTML fragment with `data-dehydrated-state`
2. PHP success path accepts that fragment
3. PHP fallback path emits client-only markup when the sidecar is unreachable

```bash
pnpm run test:php-ssr-smoke
```

Uses native `php` when `php -v` works; otherwise `docker run php:8.3-cli`. Set
`SKIP_PHP_SSR_SMOKE=1` to skip. Optional — not part of the default CI matrix yet.

---

## CMS embed flow (reference)

```mermaid
sequenceDiagram
	participant CMS as CMS controller
	participant SSR as Optional SSR service
	participant Page as HTML response
	participant Client as browserEmbed
	CMS ->> SSR: POST embed options
	alt SSR success
		SSR ->> Page: shell + dehydrated state
	else SSR timeout or error
		CMS ->> Page: client-only snippet + inline config
	end
	Page ->> Client: DOMContentLoaded
	Client ->> Client: pull data-dehydrated-state
```

---

## SPA and Next hosts

- **React SPA:** usually client-only unless you add a custom SSR route; site transitions use `mergeAll` /
  `resetMapsightCore` instead of full SSR across pages.
- **Next.js:** App Router can SSR page shells; evaluate whether Mapsight render runs in an RSC boundary or a dedicated
  API route. i18n remains host responsibility until [Decision 008](../architecture/decisions/008-i18n-approach.md)
  resolves.

---

## MPA transitions

SSR improves **first visit** to a page. When users navigate between CMS pages without full reload (rare) or between SPA
routes, declarative JSON + path actions maintain coherence — SSR is not repeated on every client navigation.

---

## Related

- [Decision 006](../architecture/decisions/006-ssr-state-hydration-goal.md)
- [CMS_PHP.md](CMS_PHP.md)
- [NEXTJS.md](NEXTJS.md)
- [Principles](../architecture/PRINCIPLES.md)
