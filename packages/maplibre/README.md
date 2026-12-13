# @mapsight/maplibre

Use a [headless Mapsight store](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless) with MapLibre. The package root exports the scene builder, camera conversions and store binding. Only `@mapsight/maplibre/web` imports MapLibre GL JS. Existing OpenLayers applications keep their current renderer.

## Browser

Install `@mapsight/maplibre`, `@mapsight/ui-headless` and `maplibre-gl` 6.22 or later in the 6.x series. Use a WebGL 2 browser. The `runtime` entry keeps React out of the bundle. This Vite example uses a local worker and a blank background, so the first feature requires no tile service.

```ts
import {setWorkerUrl} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

import "maplibre-gl/dist/maplibre-gl.css";

import {createMapLibreMap} from "@mapsight/maplibre/web";
import {interactiveFeatures} from "@mapsight/ui-headless/config/map/layers";
import {
	createHeadlessMapsightStore,
	features,
	map,
	plain,
} from "@mapsight/ui-headless/runtime";

setWorkerUrl(workerUrl);
const {store} = createHeadlessMapsightStore({
	...features({
		places: plain({
			features: [
				{
					type: "Feature",
					id: "park",
					properties: {name: "Park"},
					geometry: {type: "Point", coordinates: [0, 0]},
				},
			],
		}),
	}),
	...map(
		{sites: interactiveFeatures("places", true)},
		{center: [0, 0], zoom: 8},
	),
});

// Give the container a nonzero height.
const gl = createMapLibreMap(store, {container: "map"});
// On unmount call gl.remove() to release the map and its store binding.
```

Pass a style URL or object as `style` in the second argument. A visible `MapboxVectorLayer` with `options.styleUrl` takes over the whole base style. The highest such layer wins. Switching it off restores the fallback. See [GL JS installation](https://maplibre.org/maplibre-gl-js/docs/#installation) for other bundlers. Use the returned map for controls, custom images and other GL JS APIs. Register style-specific images again on `style.load`.

## Behavior and limits

- GeoJSON uses WGS84. View centers, constraints and fit extents use EPSG:3857. The binding converts clockwise radians and compensates for MapLibre's 512-pixel world. It keeps fractional resolution when reporting rounded zoom. The shared fit calculation assumes an unpitched Mercator view.
- Point, line and polygon styles respect opacity, selection, highlight and preselection. Layer order follows `zIndex` and declaration order. Use `clusterFeatures` on point sources and enable `clusterLabels` when the style supplies glyphs. Clicking a cluster zooms to its expansion level. Hover and click use the layer's interaction selections. Hits carry the original string ID through the reserved `__mapsight_id` property.
- For custom icons, labels, extrusion or application themes pass `styleLayers(layer, sourceId, defaults)` in the third argument. Return style-spec layers with unique IDs and the supplied source. The callback receives the original Mapsight layer definition and filtered data. Treat layer and feature objects as immutable.
- Raster sources support OSM/XYZ templates, TMS, subdomain ranges, raster TileJSON and EPSG:3857 tile WMS. Provide attribution in the style, source metadata or host UI. Only use trusted HTML for `dangerouslySetAttributionHtml`.
- Use `fitSelection: false` to leave list navigation to the host. Otherwise selection fits default to `select`. The [headless navigation options](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless#feature-navigation) also support centering without a zoom change and keeping a selection visible across resizes. Set `reducedMotion` to skip animations.
- Use `onUnsupportedLayer` to detect skipped source types and `onError` for browser map errors. OpenLayers style functions, custom projections, per-source style transformations, arbitrary WMTS grids, edit interactions and HTML overlays need renderer-specific implementations.

The [Playwright fixture](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre/e2e) exercises a real WebGL map and a plain browser list in both directions. Run `pnpm --filter @mapsight/maplibre test:e2e` with Chromium installed after building workspace dependencies.
