# @mapsight/ol-bitmap

Render an OpenLayers Canvas-2D map to a PNG on Node — no browser, no Playwright.

This package installs the OL 10.10 worker / `OffscreenCanvas` globals, draws into
[`@napi-rs/canvas`](https://github.com/Brooooooklyn/canvas), and encodes PNG.
Reuse one renderer and queue vector features after the first tile fetch.

> **Beta.** The API may change in minor releases until 1.0.

It is **not** the HTML embed sidecar. For dehydrated Redux state and
`browserEmbed`, see
[SSR and state hydration](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md).

## Install

```bash
pnpm add @mapsight/ol-bitmap ol
```

Requires Node `^24.15.0` or `^26.0.0`, and OpenLayers `^10.10`. `@napi-rs/canvas` is a native
addon (prebuilt binaries for common platforms).

## Import order

Import this package **before** `ol` in the same process. OL evaluates
`WORKER_OFFSCREEN_CANVAS` when `ol/has.js` first loads. If that flag is false,
`createMapBitmapRenderer` throws.

<!-- prettier-ignore -->
```ts
import {createMapBitmapRenderer, renderPng} from "@mapsight/ol-bitmap";
import Style from "ol/style/Style.js";
```

If another module already imported `ol`, install the env in the process entry
file first:

```ts
import "@mapsight/ol-bitmap/install-ol-node-env";
```

## Quick start

One-shot PNG:

<!-- prettier-ignore -->
```ts
import {renderPng} from "@mapsight/ol-bitmap";
import CircleStyle from "ol/style/Circle.js";
import Fill from "ol/style/Fill.js";
import Stroke from "ol/style/Stroke.js";
import Style from "ol/style/Style.js";

const {buffer} = await renderPng({
	width: 640,
	height: 480,
	view: {center: [10.52, 52.26], zoom: 14},
	layers: [
		{type: "xyz", url: "https://tiles.example.tld/{z}/{x}/{y}.png"},
		{
			type: "vector",
			style: new Style({
				image: new CircleStyle({
					radius: 6,
					fill: new Fill({color: "#dc2626"}),
					stroke: new Stroke({color: "#fff", width: 2}),
				}),
			}),
			features: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: {},
						geometry: {type: "Point", coordinates: [10.52, 52.26]},
					},
				],
			},
		},
	],
});

await writeFile("map.png", buffer);
```

Reuse a renderer when tiles stay the same and only vector features change:

```ts
import {createMapBitmapRenderer} from "@mapsight/ol-bitmap";

const renderer = await createMapBitmapRenderer({
	width: 640,
	height: 480,
	view: {center: [10.52, 52.26], zoom: 14},
	layers: [
		{type: "xyz", url: "https://tiles.example.tld/{z}/{x}/{y}.png"},
		{type: "vector", key: "pois", style},
	],
});

await renderer.render();
renderer.setVectorFeatures(geojson, "pois");
const {buffer} = await renderer.render();
renderer.dispose();
```

`renderPng` creates a renderer, renders once, and disposes. Prefer
`createMapBitmapRenderer` for more than one frame.

A renderer draws one frame at a time: overlapping `render()` calls wait for the
previous one. Tiles that failed are fetched again on the next `render()`, and
`dispose()` rejects a render that is still in progress.

## Isolated worker pool (`@mapsight/ol-bitmap/worker`)

For long-lived HTTP or SSR servers, import `@mapsight/ol-bitmap/worker` instead
of the root entry. It spawns crash-isolated Node child processes so neither
`@napi-rs/canvas` nor `ol` (nor its global `OffscreenCanvas` shims) is loaded
into the calling process.

```ts
import {
	createMapBitmapWorkerPool,
	tilePathPatternForTemplate,
} from "@mapsight/ol-bitmap/worker";

const template = "https://tiles.example.tld/{z}/{x}/{y}.png";
const pool = createMapBitmapWorkerPool({
	allowedTileOrigins: ["https://tiles.example.tld"],
	allowedTilePathPatterns: [tilePathPatternForTemplate(template)],
	timeoutMs: 4000,
	maxHeapMb: 256,
	maxRssMb: 512,
});

const {buffer} = await pool.render({
	width: 1200,
	height: 630,
	view: {center: [8.54, 47.37], zoom: 14},
	layers: [
		{type: "xyz", url: template},
		{
			type: "vector",
			style: {
				strokeColor: "#dc2626",
				strokeWidth: 4,
				haloColor: "#ffffff",
			},
			features: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: {},
						geometry: {type: "Point", coordinates: [8.54, 47.37]},
					},
				],
			},
		},
	],
});

await pool.close();
```

Each worker enforces:

- **Request validation** — the pool checks every request before queueing it:
  `width` and `height` up to 4096, finite numbers, string colours, a known
  view, and XYZ URLs on an allowed origin. Invalid requests reject with
  `invalid-request` and never reach a worker.
- **Fail-closed egress allowlist** — `fetch` only permits exact
  `allowedTileOrigins` (no query strings, no credentials, `redirect: "error"`)
  plus optional `allowedTilePathPatterns`, backed by a `net.Socket` connect
  guard. Origins are matched by hostname; the resolved IP address is not
  pinned, so only allowlist hosts whose DNS you trust.
- **Fail-closed tile loading** — non-2xx responses, responses without a PNG,
  JPEG, GIF, or WebP content type, empty or unrecognised bodies, bodies over
  8 MiB, and images wider or taller than 4096 px reject the render instead of
  returning a blank map (`failOnTileError` defaults to `true`).
- **Hard limits & recovery** — V8 `--max-old-space-size`, Linux `/proc` RSS
  cap, hard `SIGKILL` deadline + automatic respawn, `maxJobsPerWorker`
  retirement, and a consecutive-failure circuit breaker. A worker still over
  the RSS cap after a render is retired before it takes the next job.

`render()` rejects with a `MapBitmapWorkerError` whose `code` is one of
`invalid-request`, `queue-full`, `breaker-open`, `timeout`, `memory`, `crash`,
`invalid-output`, `render-error`, or `closed`. Only worker failures count
toward the circuit breaker; `invalid-request` (including tile URLs the egress
guard refuses) does not.

## Layers

| Spec                                       | Role                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `{type: "xyz", url}`                       | Tile layer. Tiles are fetched with an explicit User-Agent (does not patch global `fetch`).             |
| `{type: "vector", style, key?, features?}` | Vector layer. Default `key` is `"vector"`. Use `setVectorFeatures(features, key)` to replace features. |
| `{type: "layer", layer}`                   | Pass a constructed OpenLayers layer.                                                                   |

View `center` is lon/lat (`EPSG:4326`). To pass it in other coordinates, set
`projection` to any projection that OpenLayers knows, such as `EPSG:3857` or
`EPSG:32632`. Define others, such as `EPSG:25832`, with `proj4` and pass it to
`register()` from `ol/proj/proj4`. The map view is always Web Mercator internally.

`render()` rejects if a style function throws.

Pass `userAgent` to override the default
`MapsightOlBitmap/1.0 (+https://github.com/open-mapsight/mapsight)`.

## Limits

- Canvas-2D styles only (`ol/style/Style`, `Icon`, `Circle`, compiled style
  functions). `WebGLVectorLayer` and other WebGL layers are not supported.
- Process-wide DOM/canvas shims. Do not import this package in a browser bundle.
- Tile hosts that block unknown User-Agents need `userAgent` or a proxy.
- XYZ tiles must be PNG, JPEG, GIF, or WebP, served with one of those image
  content types, at most 8 MiB and 4096 px per side. The format is read from
  the file header.

## Monorepo

```bash
pnpm --filter @mapsight/ol-bitmap test
pnpm --filter @mapsight/ol-bitmap typecheck
pnpm --filter @mapsight/ol-bitmap build
```
