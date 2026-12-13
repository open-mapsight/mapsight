# @mapsight/react-native

Render a Mapsight map and feature list on iOS or Android. Both components use the same [headless store](https://github.com/open-mapsight/mapsight/tree/main/packages/ui-headless) through React Redux. A list selection updates the map, and tapping a selectable feature updates the list.

## Setup

Use React Native 0.88.2, React 19.3 and React Redux 9.3.1 with `@mapsight/react-native` and `@mapsight/ui-headless`. For maps, install `@maplibre/maplibre-react-native` 11.5.2 or a later 11.x release. Follow the [native setup](https://maplibre.org/maplibre-react-native/docs/setup/getting-started/) and rebuild the native app. Expo hosts need a development build with the native module linked.

For a list alone, import `MapsightFeatureList` from `@mapsight/react-native/list`. That entry point works without the native map peer. The package root and `@mapsight/react-native/map` require it.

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
- Use WGS84 GeoJSON and Web Mercator view coordinates. Native support for style properties, expressions and tile URL placeholders depends on the platform SDK. OpenLayers style functions and editing controls require separate implementations.

## List

- `MapsightFeatureList` takes React Native `FlatList` props, including headers and separators. It uses the configured list source and selection, query, distance sorting and current page. Set `autoload`, `filter` or `sort` to `false` to disable those behaviors. Use `listControllerName` for a different list controller.
- To style the built-in row, pass `rowStyles` with `container` and `label` styles or a function of the row, such as `rowStyles={({selected}) => ({label: selected ? styles.active : styles.label})}`. This replaces the default spacing and typography. Pass `rowStyles={{}}` for an unstyled row. A custom `renderItem` owns its own presentation.
- The default row uses `listName`, `name` or the feature ID. It exposes selected and disabled states to accessibility services. A custom `renderItem` receives `{item, index, selected, disabled, onPress}`. Forward the press handler and accessibility states to the row.
- `onSelect` receives the feature after a row press or `null` on deselection. `renderEmpty` receives the source state (`missing`, `idle`, `loading`, `ok` or `error`).
