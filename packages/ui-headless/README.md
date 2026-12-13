# `@mapsight/ui-headless`

Platform-agnostic state, selectors, config builders, filters, i18n, and React hooks for Mapsight applications.

This package carries zero browser DOM, React DOM, or OpenLayers runtime dependencies so the same business logic can power both [`@mapsight/ui`](https://github.com/open-mapsight/mapsight/tree/main/packages/ui) on the web and native clients (for example React Native with MapLibre Native).

`@mapsight/ui` re-exports these modules for backwards compatibility.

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
