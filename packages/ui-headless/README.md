# `@mapsight/ui-headless`

Platform-agnostic state, selectors, config builders, filters, i18n, and React hooks for Mapsight applications.

This package makes no browser DOM, React DOM or OpenLayers runtime imports. The same business logic can power both [`@mapsight/ui`](https://github.com/open-mapsight/mapsight/tree/main/packages/ui) on the web and native clients (for example React Native with MapLibre Native).

`@mapsight/ui` re-exports these modules for backwards compatibility.

## Maps and lists without React

The `@mapsight/ui-headless/runtime` entry exports store creation, configuration, selectors, actions, plugins and the map renderer binding. It loads neither React nor React Redux. The package root also exports React hooks. Package managers can still install React and OpenLayers dependencies for the hook and OpenLayers APIs.

Configure `...featureList("places", true)` alongside the matching feature source. Reuse a selector for each list. The result includes `features` (source data), `filteredFeatures` (current page), `featureCount` (before paging) and `page`. The selection action clears hover and respects the list's configured selection.

```ts
import {
	createFeatureListSelector,
	filterListQuery,
	selectListFeature,
} from "@mapsight/ui-headless/runtime";

const page = createFeatureListSelector({sort: false});
store.dispatch(filterListQuery("park"));
const [first] = page(store.getState()).filteredFeatures;
if (first) store.dispatch(selectListFeature(first.id));
// To clear the selection, dispatch selectListFeature(null).
```

See the [plain browser example](https://github.com/open-mapsight/mapsight/blob/main/packages/maplibre/e2e/fixture.ts) for a list linked to MapLibre GL JS. The [React Native package](https://github.com/open-mapsight/mapsight/tree/main/packages/react-native) uses the same selector and action.

## Feature details on a server

If there is no `window`, `setFeatureDetailsUrl()` only loads documents from the origin of `createOptions.baseUrl` and from `createOptions.detailsUrlOrigins`. Otherwise the details stay empty, so that the browser can load them. See [What a server render loads](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/SSR_HYDRATION.md#what-a-server-render-loads).

## Custom maps

Import `bindMapRenderer` from `@mapsight/ui-headless/map-renderer` to connect a
headless store without importing the React hook entry point. The adapter receives
visible layers with filtered features and selection state, view changes and
one-shot commands. Source and feature fits use EPSG:3857 bounds derived from
WGS84 GeoJSON. View centers use EPSG:3857 and rotation is clockwise in radians.

```ts
const binding = bindMapRenderer(store, {
	render: (layers) => drawLayers(layers),
	view: (view, previous) => applyView(view, previous),
	command: (command) => runCameraCommand(command),
});

// In the renderer's event handlers
binding.reportSize([800, 600]);
binding.reportView({center: [0, 0], zoom: 8, rotation: 0});
binding.interact("places", "touch", "park");
binding.interact("places", "mouseover"); // clear hover

// On unmount
binding.dispose();
```

Commands run after the Redux reduction, so synchronous renderer feedback is
safe. Reporting a view preserves constraints and does not echo the sample to
the adapter. A layer with no explicit visibility defaults to visible. Missing
or cyclic prerequisites hide dependent layers. The store owns loading and
refresh timers across renderer mounts.

## Feature navigation

Both MapLibre adapters use `createFeatureNavigation()`. Custom renderers can use one instance per map. Pass each current and previous render layer to `changed` after a source or selection update, and the current layer to `resized` after a layout change. A request is either a fit in EPSG:3857 or an animation to a projected center. No request means the camera can stay put.

Set these options on a vector feature source.

- `fitAllFeaturesInView` or `centerAllFeaturesInView` accepts `true` or `"once"`. Centering preserves zoom. Fitting takes precedence.
- For selection-driven navigation, `fitFeaturesInViewSelections` defaults to `["select"]`. Set it to `[]` and `centerFeaturesInViewSelections` to `["select"]` to pan only. Use `centerFeaturesInViewOptions.duration` for timing.
- A resize keeps the selections in `keepFeaturesInViewSelections` visible (default `["select"]`). Use `keepAllFeaturesInView` for the whole layer.
- `fitFeaturesInViewOptions` and `keepFeaturesInViewOptions` support `duration`, `maxZoom`, `minResolution`, `padding` in top/right/bottom/left order, `skipIfInView` and `keepZoom`. The resize default avoids zooming in. The shared navigation helper uses 32 pixels of padding on each side by default.

## Feature editing

`createFeatureEditor` from `@mapsight/ui-headless/runtime` binds to one vector layer and uses its feature source. For local editing, configure the source with `{...plain({features: []}), enableHistory: true, historyLimit: 50}`. History is optional.

```ts
import {createFeatureEditor} from "@mapsight/ui-headless/runtime";

const editor = createFeatureEditor(store, {layerId: "sites"});
editor.setMode("DRAW_LINESTRING");
editor.tap([1, 2]);
editor.tap([2, 3]);
editor.finish();
editor.undo();
editor.redo();
editor.dispose();
```

Use one editor instance for the lifetime of the input. The [MapLibre bindings](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre#editing) supply the gestures. A custom renderer can call `tap([longitude, latitude], {featureId})` to pick a feature and pass `{handle}` with a handle index to pick a vertex. For a drag, call `begin(position, hit)`, send samples to `move(position)` and commit with `tap(position)`. Read the preview with `getSnapshot()` and subscribe with `subscribe(listener)`. These functions also work with React's `useSyncExternalStore`.

- `DRAW_POINT` commits immediately. `DRAW_LINESTRING` and `DRAW_POLYGON` accumulate vertices until `finish()`. Use `canFinish` to enable a toolbar button. Set `createId` and `properties` to customize new features. For a dedicated input, `replacePrevious: true` replaces **all** features in the source, including filtered features, in one edit.
- `MODIFY` exposes vertices and segment midpoints. Pick a midpoint and place it to insert a vertex. `TRANSLATE` moves the entire geometry by the projected displacement. `remove()` removes the last sketch point, a picked vertex or the focused feature. `cancel()` abandons the current edit.
- `NAVIGATE` and `SELECT` leave interactions to the layer configuration. Switching modes discards unfinished work. A refreshed source, a hidden layer or a filter that hides the edited feature also cancels the draft.
- Each completed edit dispatches one source mutation. Undo removes an unfinished sketch's last vertex or cancels an active placement before stepping through source history. The host owns persistence. Call `dispose()` when the editor is retired.

Edits preserve properties and additional coordinate dimensions. Supported input includes points, lines, polygon rings and their multipart forms. The editor checks minimum vertex counts and ring closure. Applications that require topology validation, snapping or antimeridian handling must supply those separately.
