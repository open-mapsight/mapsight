# @mapsight/react-native

Render a Mapsight map and feature list on iOS or Android. Both components use the same [headless store](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless) through React Redux. A list selection updates the map, and tapping a selectable feature updates the list.

## Setup

Use React Native 0.88.2, React 19.3 and React Redux 9.3.1 with `@mapsight/react-native` and `@mapsight/ui-headless`. For maps, install `@maplibre/maplibre-react-native` 11.5.2 or a later 11.x release. Follow the [native setup](https://maplibre.org/maplibre-react-native/docs/setup/getting-started/) and rebuild the native app. Expo hosts need a development build with the native module linked.

For a list alone, import `MapsightFeatureList` from `@mapsight/react-native/list`. That entry point works without the native map peer. The package root and `@mapsight/react-native/map` require it.

### Metro / Babel setup

Stock React Native Metro configurations need two Babel plugins to transform MapLibre's class static blocks and Zod's namespace re-exports:

```sh
npm i -D @babel/plugin-transform-class-static-block@7 @babel/plugin-transform-export-namespace-from@7
```

Add them to `babel.config.js` alongside the React Native preset:

```js
module.exports = {
	presets: ["module:@react-native/babel-preset"],
	plugins: [
		"@babel/plugin-transform-class-static-block",
		"@babel/plugin-transform-export-namespace-from",
	],
};
```

## Map and list

Create the store once per app instance. This example starts with a blank style and one point, without requesting tiles.

```tsx
import {View} from "react-native";
import {Provider} from "react-redux";

import {MapsightFeatureList, MapsightMap} from "@mapsight/react-native";
import {
	createHeadlessMapsightStore,
	featureList,
	features,
	map,
	plain,
} from "@mapsight/ui-headless";
import {interactiveFeatures} from "@mapsight/ui-headless/config/map/layers";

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
	...featureList("places", true),
	...map(
		{sites: interactiveFeatures("places", true)},
		{center: [0, 0], zoom: 8},
	),
});

export default function App() {
	return (
		<Provider store={store}>
			<View style={{flex: 1}}>
				<MapsightMap style={{flex: 2}} />
				<MapsightFeatureList style={{flex: 1}} />
			</View>
		</Provider>
	);
}
```

## Map

- `mapStyle` accepts a native MapLibre style object or URL. A visible Mapsight base style takes precedence. Pass native map props, callbacks, a map ref or children such as `Images` directly to `MapsightMap`. The component manages the camera.
- Use `options` for the [shared MapLibre settings and layer support](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre#behavior-and-limits), including `styleLayers`, `reducedMotion`, `clusterLabels` and `fitSelection`. Keep the options object stable across renders. Replacing it reconnects the renderer. Use one map per controller.
- Layout and completed camera changes update Mapsight. Feature taps use the layer's `touch` selection. Cluster taps request the expansion zoom. Handle rejected camera and cluster operations with `onCommandError`.
- Use WGS84 GeoJSON and Web Mercator view coordinates. Native support for style properties, expressions and tile URL placeholders depends on the platform SDK. Use [compiled vector styles](https://github.com/open-mapsight/mapsight/tree/main/packages/maplibre#shared-vector-styles) to share Mapsight stylesheet rules with the browser.

## Live data

Sources that refresh in an interval (`xhrJsonRefreshing()`) also do so while the app is in the background, as far as the system runs timers there. Stop them with the state of the app:

```tsx
import {useEffect} from "react";
import {AppState} from "react-native";

import {
	resumeRefresh,
	suspendRefresh,
} from "@mapsight/core/lib/feature-sources/actions";

useEffect(() => {
	const subscription = AppState.addEventListener("change", (state) => {
		store.dispatch(state === "active" ? resumeRefresh() : suspendRefresh());
	});
	return () => subscription.remove();
}, []);
```

A refresh that is due by then starts when the app returns. `pauseWhenHidden` is for browsers and has no effect here. See [Live data](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/FEATURE_SOURCES.md#live-data) for the waits after errors.

## Editing with taps

Create a [feature editor](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless#feature-editing) once for the target layer and pass it to the map.

```tsx
const editor = createFeatureEditor(store, {layerId: "sites"});
const options = {editor};
editor.setMode("MODIFY");
// In the component under Provider
<MapsightMap options={options} style={{flex: 1}} />;
```

Import `createFeatureEditor` from `@mapsight/ui-headless/runtime`. Tap a line or polygon, tap a vertex or midpoint handle, then tap the new location. For points and whole-feature translation, tap the feature and then its destination. Native pan and pinch gestures stay available. Drawing uses map taps. Use host controls for `finish()`, `cancel()`, `remove()`, `undo()` and `redo()`. Editing consumes source and background taps while active. Set `NAVIGATE` to restore ordinary press behavior. The owner calls `editor.dispose()` at teardown.

## List

- `MapsightFeatureList` takes React Native `FlatList` props, including headers and separators. It uses the configured list source and selection, query, distance sorting and current page. Set `autoload`, `filter` or `sort` to `false` to disable those behaviors. Use `listControllerName` for a different list controller.
- To style the built-in row, pass `rowStyles` with `container` and `label` styles or a function of the row, such as `rowStyles={({selected}) => ({label: selected ? styles.active : styles.label})}`. This replaces the default spacing and typography. Pass `rowStyles={{}}` for an unstyled row. A custom `renderItem` owns its own presentation.
- The default row uses `listName`, `name` or the feature ID. It exposes selected and disabled states to accessibility services. A custom `renderItem` receives `{item, index, selected, disabled, onPress}`. Forward the press handler and accessibility states to the row.
- `onSelect` receives the feature after a row press or `null` on deselection. `renderEmpty` receives the source state (`missing`, `idle`, `loading`, `ok` or `error`).

## Testing the packaged example

From a [repository checkout](https://github.com/open-mapsight/mapsight) with workspace dependencies installed, run `pnpm test:react-native:metro`. This builds the local packages, installs their tarballs with npm in a temporary app, bundles the map and list example above for Android and iOS, and compiles the bundles with Hermes. The check requires registry access on a cold cache. It tests JavaScript packaging only and does not require the native SDKs.
