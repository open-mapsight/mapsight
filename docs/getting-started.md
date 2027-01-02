# Getting started

This page builds a map with two places and a list, in a plain Vite project. **No municipal stack required.** CI runs
the files below, so you can copy them as they are.

To start from a complete app instead, copy a starter:
[React SPA](../starters/mapsight-vite-spa-starter), [Next.js](../starters/mapsight-next-starter) or
[CMS page](../starters/mapsight-host-starter).

Mapsight in this repository is **WIP** — the steps below reflect the npm library contract; production CMS deployments
add host builds, data pipelines, and ops layers (see [Integration overview](integration/OVERVIEW.md)).

---

## 1. Install

You need Node 24 or newer.

```bash
pnpm add --allow-build=@parcel/watcher @mapsight/ui @mapsight/core @mapsight/lib-ol @mapsight/traffic-style ol react react-dom
pnpm add -D vite sass breakpoint-sass hint.css
```

pnpm 11 and newer stop until you decide whether `@parcel/watcher`, a dependency of Sass, may run its install script.
`--allow-build` allows it and saves your answer in `pnpm-workspace.yaml`. Leave it out if you use npm.

The Mapsight styles are SCSS files. They import `breakpoint-sass` and `hint.css`, and pnpm only finds packages that
your project lists itself.

---

## 2. Add the files

**`index.html`**

```html
<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>My map</title>
	</head>
	<body>
		<div id="map"></div>
		<script type="module" src="/src/main.ts"></script>
	</body>
</html>
```

**`public/places.geojson`**

```json
{
	"type": "FeatureCollection",
	"features": [
		{
			"type": "Feature",
			"id": "town-hall",
			"geometry": {"type": "Point", "coordinates": [10.527, 52.264]},
			"properties": {"name": "Town hall", "mapsightIconId": "museum"}
		},
		{
			"type": "Feature",
			"id": "station",
			"geometry": {"type": "Point", "coordinates": [10.54, 52.252]},
			"properties": {
				"name": "Central station",
				"mapsightIconId": "charging-station"
			}
		}
	]
}
```

**`src/main.ts`**

```ts
import {fromLonLat} from "ol/proj";

import styleFunction from "@mapsight/traffic-style/default";
import {featureList, features, map} from "@mapsight/ui/config";
import {xhrJson} from "@mapsight/ui/config/feature/sources";
import {
	interactiveFeatures,
	metaData,
	osm,
} from "@mapsight/ui/config/map/layers";
import browserEmbed from "@mapsight/ui/embed/browser";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";

import "./style.scss";

const container = document.getElementById("map");
if (!container) {
	throw new Error("The page has no #map element");
}

const layers = {
	basemap: osm(
		"https://tile.openstreetmap.org/{z}/{x}/{y}.png",
		true,
		metaData("OpenStreetMap", "© OpenStreetMap contributors"),
	),
	places: interactiveFeatures("places", true, metaData("Places"), {
		style: "features",
	}),
};

browserEmbed(container, {
	styleFunction,
	baseMapsightConfig: {
		...map(layers, {center: fromLonLat([10.53, 52.26]), zoom: 13}),
		...features({places: xhrJson("/places.geojson")}),
		...featureList("places", true),
	},
	createOptions: {
		lang: "en",
		plugins: createDefaultPlugins(),
		uiState: {
			map: {show: true},
			list: {show: true},
			// The address search needs a server, see `createOptions.searchUrl`.
			searchInMap: false,
		},
	},
});
```

**`src/style.scss`**

```scss
@use "@mapsight/ui/src/scss/variables" with (
	$ms3-iconPath: "@mapsight/ui/img/",
	$ms3-option-mapOverlayButtonsShowLabel: false,
	$ms3-rem-px-ratio: 16
);
@use "@mapsight/ui/src/scss/reset";
@use "@mapsight/ui/src/scss/default";
@use "@mapsight/ui/src/scss/themes/2022-03" as theme;

body {
	font-family: system-ui, sans-serif;
}
```

**`vite.config.ts`**

```ts
import {defineConfig} from "vite";

export default defineConfig({
	css: {
		preprocessorOptions: {
			scss: {loadPaths: ["node_modules"], quietDeps: true},
		},
	},
});
```

---

## 3. Run it

```bash
pnpm exec vite
```

Open the address that Vite prints. You see a map with two icons and a list with "Town hall" and "Central station".
Select an entry to highlight it on the map.

If the page stays empty, check these three settings. Mapsight does not report them:

- `uiState.map.show` and `uiState.list.show` are off by default.
- `plugins` is empty by default. Without `createDefaultPlugins()` no map is created.
- `browserEmbed()` renders the app. `create()` only prepares it; see
  [Embed API](integration/CONFIG_REFERENCE.md#embed-api).

**Basemaps:** the OpenStreetMap tile server is fine for local development. Production hosts usually use a self-hosted or
proxied basemap — see [Ecosystem § basemaps](architecture/ECOSYSTEM.md).

**Config:** it is validated in development — see [Config reference](integration/CONFIG_REFERENCE.md).

**Styles:** `@mapsight/traffic-style/default` is a ready-made style with icons. To write your own, see
[traffic-style README](../packages/traffic-style/README.md) and
[vector-style-compiler README](../packages/vector-style-compiler/README.md). Modules that were generated by
`@mapsight/vector-style-compiler` before **13.3.0** import `@mapsight/lib-js`. Generate them again, or add that package
to your project.

---

## 4. CMS embed path

CMS hosts use Vite lib mode, stable asset URLs, and **`browserEmbed`** from `@mapsight/ui/embed/browser`:

```ts
import browserEmbed from "@mapsight/ui/embed/browser";

import {simpleMap} from "./presets/simpleMap";

browserEmbed(containerElement, simpleMap({/* inline options */}));
```

Full build + snippet pattern: [CMS_PHP](integration/CMS_PHP.md), the reference starter [
`starters/mapsight-host-starter`](../starters/mapsight-host-starter), and [
`@mapsight/vite-host-embed`](../packages/vite-host-embed/README.md).

For count-aggregator CMS pages (full app shell, not lib-mode map embeds), see [
`count-aggregator-ui`](../packages/count-aggregator-ui/README.md#cms-app-shell-embed).

---

## Next steps

| Goal                    | Read                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| Full config anatomy     | [CONFIG_REFERENCE](integration/CONFIG_REFERENCE.md)               |
| SPA integration         | [REACT_SPA](integration/REACT_SPA.md)                             |
| Your own interface      | [CUSTOM_INTERFACE](integration/CUSTOM_INTERFACE.md)               |
| Next.js                 | [NEXTJS](integration/NEXTJS.md)                                   |
| Municipal data pipeline | [PULP](integration/PULP.md)                                       |
| Architecture depth      | [Redux architecture](../packages/core/docs/REDUX_ARCHITECTURE.md) |
