# @mapsight/ssr-sidecar

Generic Node 24 HTTP process for Mapsight HTML embed SSR.

Hosts pull `ghcr.io/open-mapsight/ssr-sidecar` and bind-mount their product
`render.js`. The image ships only this process plus a contract stub — never a
host bundle.

npm `@mapsight/ssr-sidecar` is how the image is built and tested. Host stacks
pull the image; they do not `pnpm add` this package.

The current dist-tag is **`beta`**.

## Public contract

| Method | Path         | Response                                     |
| ------ | ------------ | -------------------------------------------- |
| `GET`  | `/health`    | `ok`                                         |
| `POST` | `/v1/render` | JSON `{ v: 1, html, state, pageMeta, meta }` |
| `POST` | `/v1/og`     | `image/png` of the request's place           |
| `POST` | `/v1/purge`  | JSON `string[]` of deleted cache keys        |
| `POST` | `/purge`     | JSON `string[]` of deleted cache keys        |

There is no `POST /render`. Unknown routes return `404`.

`POST /v1/render` accepts:

```json
{
	"preset": "simpleMap",
	"options": {
		"containerId": "mapsight-embed-1"
	}
}
```

Errors are `{ v: 1, error: { code, message } }` with `VALIDATION`,
`BODY_TOO_LARGE`, `RENDER_FAILED`, `RENDER_TIMEOUT`, or `NOT_FOUND`.

`render()`, `renderEnvelope()` and `renderOgImage()` get `{ signal }` as second
argument. If they take longer than `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`, the client
gets `504 RENDER_TIMEOUT` and the signal aborts. Pass it to `fetch()` so that
abandoned work stops. A render that blocks the event loop cannot be interrupted.

`POST /v1/og` takes the same body as `/v1/render` and answers with the PNG
the product module's `renderOgImage(body)` returns for the `?feature=` on
`options.requestUrl`, or `404 NOT_FOUND` when there is no renderer or it returns
null or an empty card. Hosts call it from their own public Open Graph
endpoint, which keeps the sidecar off public ingress, and serve their static
card on `404`.

`POST /v1/purge` and `POST /purge` accept `{ "urls": ["https://…/file.geojson"] }`
or `{}` / no `urls` to clear all. Both clear the sidecar's opt-in feature-source
cache (when enabled) and forward to the product module's `purge(urls?)` export,
returning the deduplicated list of deleted keys.

Keep the process off public ingress.

## Image

```bash
docker pull ghcr.io/open-mapsight/ssr-sidecar:beta
```

Bind-mount the host `dist-ssr` and point at the product module:

```yaml
services:
    ssr:
        image: ghcr.io/open-mapsight/ssr-sidecar:beta
        environment:
            MAPSIGHT_SSR_MODULE: /host/render.js
        volumes:
            - ${LOCAL_SSR_MOUNT}:/host:ro
        ports:
            - "127.0.0.1:4123:4123"
```

The stub module at `/app/dist/render.js` is the default when nothing is mounted.

## Environment

| Variable                                     | Role                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `MAPSIGHT_SSR_HOST`                          | Bind address (default `0.0.0.0`)                                                                                                      |
| `MAPSIGHT_SSR_PORT`                          | Bind port (default `4123`)                                                                                                            |
| `MAPSIGHT_SSR_MODULE`                        | ESM module exporting `render()` (and optionally `renderEnvelope()`, `renderOgImage()`, `purge()`)                                     |
| `MAPSIGHT_SSR_RENDER_TIMEOUT_MS`             | Answer `504` if the module takes longer (default `75000`, `0` for no limit)                                                           |
| `MAPSIGHT_SSR_AWAIT_TIMEOUT_MS`              | How long a render waits for data. Read by the product module, not this server. Keep it below the render timeout                       |
| `MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES`     | Opt-in bounded in-process `Map` cache for `GET` JSON/GeoJSON feature sources (`0` = disabled by default; `1`–`10000` enables LRU cap) |
| `MAPSIGHT_SSR_FEATURE_CACHE_TTL_MS`          | Default and maximum freshness TTL in milliseconds when the feature cache is enabled (default `300000`)                                |
| `MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRY_BYTES` | Maximum response body size in bytes eligible for caching (default `10485760` = 10 MiB)                                                |
| `MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE`         | Opt-in (`true`/`1`, default `false`) trimming of derived `featureSources.*.ids` and `featuresById` from `/v1/render` HTML and `state` |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`    | Installed via `http.setGlobalProxyFromEnv`                                                                                            |
| `MAPSIGHT_SSR_HTTP_ORIGINS`                  | Comma hosts rewritten `https` → `http` for hairpin fetches                                                                            |

## Opt-in feature-source cache

Set `MAPSIGHT_SSR_FEATURE_CACHE_MAX_ENTRIES` (for example `128`) or pass
`featureSourceCache` to `startSsrSidecar()` to enable an in-process LRU `Map`
cache for `GET` JSON/GeoJSON fetches made by the mounted product module:

- **Bounded memory:** least-recently-used eviction keeps at most `maxEntries`
  documents, and responses larger than `maxEntryBytes` are skipped.
- **Freshness and `ETag` revalidation:** origin `Cache-Control` (`s-maxage`,
  `max-age`, `Expires`) is respected and clamped to `ttlMs`. Expired or
  `no-cache` entries with `ETag` or `Last-Modified` revalidate with
  `If-None-Match` / `If-Modified-Since` and reuse the body on `304 Not Modified`.
- **Conditional and private bypass:** requests carrying `If-None-Match`,
  `If-Modified-Since`, `If-Match`, `If-Unmodified-Since`, `If-Range`,
  `Authorization`, `Cookie`, `Range`, non-`GET` methods, or caller `no-cache` /
  `no-store` directives bypass the cache. Responses with `no-store`, `private`,
  `Set-Cookie`, `Vary: *|Cookie|Authorization`, non-`200` status, or non-JSON
  content types (such as HTML feature details) are never stored or shared.
- **Concurrency and purge safety:** concurrent misses coalesce into a single
  upstream fetch with per-request `AbortSignal` isolation. `POST /v1/purge` and
  `POST /purge` bump a generation counter so in-flight pre-publish fetches
  cannot write stale data back after purge.

## Opt-in dehydrated-state trimming

Set `MAPSIGHT_SSR_TRIM_DEHYDRATED_STATE=true` (or pass
`trimDehydratedState: true` to `startSsrSidecar()`) to strip derived
`featureSources.*.ids` and `featureSources.*.featuresById` indexes from both the
`state` object and the root element's `data-dehydrated-state` attribute in
`/v1/render` responses.

This defaults to **`false`** because the browser bundle must run
`@mapsight/core` `>= 14.3.0`, which rebuilds those indexes during store
initialization before React hydration captures `serverState`. See
[Compact feature-source SSR indexes](https://github.com/open-mapsight/mapsight/blob/main/packages/ui/docs/COMPACT_SSR.md)
for compatibility details.

## Develop

```bash
pnpm --filter @mapsight/ssr-sidecar test
pnpm --filter @mapsight/ssr-sidecar typecheck
pnpm --filter @mapsight/ssr-sidecar build
```

Hydration contract:
[SSR and state hydration](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md).
