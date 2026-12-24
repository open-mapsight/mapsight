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

### Standalone `@mapsight/ui` overlays

Hosts rendering React overlays on top of `createMapLibreMap` can mount standalone overlay components (`ZoomButtons`, `UserGeoLocationButton`, `Logo`, `Attribution`) inside a React Redux `<Provider store={store}>`:

- Import components from their subpaths (for example `@mapsight/ui/components/map-overlay/zoom-buttons`) rather than the `@mapsight/ui` package root, which loads OpenLayers controllers.
- When rendering `<Attribution />`, pass `attributionControl: false` in `createMapLibreMap`'s `mapOptions` so MapLibre GL JS's built-in attribution control does not duplicate it. Credits embedded in `mapOptions.style` or a `MapboxVectorLayer` style JSON are not automatically copied into Mapsight layer `metaData`; mirror them on a visible layer's `metaData` or pass them as `<Attribution>` children.
- Provide `<FutureFlagsContext.Provider value={{v8_attributionText: true}}>` (or `<AppContext future={{v8_attributionText: true}}>`) so plain `metaData.attribution` strings are escaped as text, matching `@mapsight/maplibre`'s raster source handling.

## Shared vector styles

Compile a trusted Mapsight stylesheet at build time with [@mapsight/vector-style-compiler](https://github.com/open-mapsight/mapsight/tree/main/packages/vector-style-compiler). The default output still targets OpenLayers. Use the same input with the declarations option for both MapLibre targets.

```sh
pnpm exec vector-style-compiler styles.scss --declarations --name styles --output src/generated
```

```css
#features [geometry|type="Point"] {
	image-type: circle;
	circle-radius: calc(attr(--env-zoom) + 1);
	circle-fill-color: attr(color);
}
#features [state="select"] {
	circle-fill-color: blue;
	circle-radius: 20;
}
```

```js
import declarations from "./generated/styles.js";

const options = {vectorStyle: {declarations, onUnsupported: console.warn}};
const gl = createMapLibreMap(store, {container: "map"}, options);
// React Native uses the same options object on <MapsightMap options={options} />.
```

Layer style names and environment objects select rules. Supply shared defaults through `vectorStyle.env`. The bridge exposes the rounded Mapsight zoom, exact view resolution, rotation in radians and viewport size through the style environment. It stores paint values on copies of the input features and updates selection expressions without resending the source. It supports grouped styles, z-index, visibility, polygon fills, dashed strokes, circles, icons and text with offsets and halos. The base style supplies glyphs and fonts. Text shaping and collision handling follow MapLibre.

Register icons in the browser with `addImage` or in the native map with `Images`. By default the resolved source string is the registered image ID. For sprite sheets, use `iconName(src, {x, y, width, height})` to return a registered crop ID or `undefined` to skip it. Return `{id, width, height}` when an anchor needs image dimensions absent from the stylesheet. For styles that call runtime icon helpers, supply `mapsightRuntimeIcon` and `mapsightRuntimeIconSize` through `env`.

`onUnsupported` receives each part of a style that is not drawn once per map: properties such as `stroke.offset` or `text.rotation`, derived geometries, geometry collections, unsupported image types and missing anchor dimensions. Without the callback, development builds log a warning. The converter handles the common stylesheet subset. Custom JavaScript OpenLayers style functions and renderer-specific options still require a host adapter. Use `styleLayers` to adjust the generated layers.

## Editing

Create a [headless editor](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless#feature-editing) for a visible vector layer and pass it in the same options object as the style. Enable history on the feature source to support undo and redo across completed edits.

```ts
import {createFeatureEditor} from "@mapsight/ui-headless/runtime";

const editor = createFeatureEditor(store, {layerId: "sites"});
const gl = createMapLibreMap(store, {container: "map"}, {editor});
editor.setMode("DRAW_POLYGON");
// When the input is retired, call gl.remove() and editor.dispose().
```

- Draw a point with one tap. For lines and polygons, add vertices and finish with Enter, a double click, a tap on the last line vertex or first polygon vertex, or a host button calling `editor.finish()`.
- In `MODIFY`, pick a line or polygon to show handles. Drag a vertex to move it or a smaller midpoint to insert a vertex. Points can be dragged directly. In `TRANSLATE`, drag any part of the feature to move it. Both modes also support tapping the target and then tapping its destination.
- With the canvas focused, Escape cancels, Delete or Backspace removes the picked vertex or feature, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes. Switch to `NAVIGATE` to resume ordinary selection.
- Drafts use a separate unclustered GeoJSON source. The editor accepts hits on the target layer and keeps its selection from moving the camera during the edit. The host supplies toolbars and save behavior.
- Use `styleEditorLayers(snapshot, sourceId, defaults)` on web or native to style the draft independently of saved features. Return layers for the supplied source and keep a visible point layer for hit testing the handles. The handle properties include `kind` (vertex or midpoint) and `active`.

## Behavior and limits

- GeoJSON uses WGS84. View centers, constraints and fit extents use EPSG:3857. The binding converts clockwise radians and compensates for MapLibre's 512-pixel world. It keeps fractional resolution when reporting rounded zoom. The shared fit calculation assumes an unpitched Mercator view.
- Point, line and polygon styles respect opacity, selection, highlight and preselection. Layer order follows `zIndex` and declaration order. Use `clusterFeatures` on point sources and enable `clusterLabels` when the style supplies glyphs. Clicking a cluster zooms to its expansion level. Hover and click use the layer's interaction selections. Hits carry the original string ID through the reserved `__mapsight_id` property.
- For custom icons, labels, extrusion or application themes pass `styleLayers(layer, sourceId, defaults)` in the third argument. Return style-spec layers with unique IDs and the supplied source. The callback receives the original Mapsight layer definition and filtered data. Treat layer and feature objects as immutable.
- Raster sources support OSM/XYZ templates, TMS, subdomain ranges, raster TileJSON and EPSG:3857 tile WMS. Provide attribution in the style, source metadata or host UI. Only use trusted HTML for `dangerouslySetAttributionHtml`.
- If the map has no space left after padding, the binding waits for a larger layout before fitting bounds or features. A newer camera command replaces the pending fit. Automatic feature fits use 32 pixels of padding on each side by default.
- Use `fitSelection: false` to leave list navigation to the host. Otherwise selection fits default to `select`. The [headless navigation options](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless#feature-navigation) also support centering without a zoom change and keeping a selection visible across resizes. Set `reducedMotion` to skip animations.
- `onUnsupportedLayer` is called once for each layer that is skipped because of its source type or projection. Without the callback, development builds log a warning. Use `onError` for browser map errors. Custom projections, arbitrary WMTS grids and HTML overlays need renderer-specific implementations.

The [Playwright fixture](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre/e2e) exercises a real WebGL map and a plain browser list in both directions. Run `pnpm --filter @mapsight/maplibre test:e2e` with Chromium installed after building workspace dependencies.
