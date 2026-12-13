import {
	type RefObject,
	memo,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import type {NativeSyntheticEvent} from "react-native";
import {useStore} from "react-redux";

import {
	Camera,
	type CameraRef,
	type CameraStop,
	GeoJSONSource,
	type GeoJSONSourceRef,
	Layer,
	type MapProps,
	Map as NativeMap,
	type PressEventWithFeatures,
	RasterSource,
} from "@maplibre/maplibre-react-native";
import {
	type Camera as CameraMove,
	type Constraints,
	type LayerGroup,
	type MapLibreBinding,
	type MapLibreOptions,
	type Position,
	type Scene,
	bindMapLibre,
	featureIdProperty,
} from "@mapsight/maplibre";
import type {MapsightUiStore} from "@mapsight/ui-headless";
import useCallbackRef from "@mapsight/ui-headless/hooks/useCallbackRef";

const emptyStyle: MapProps["mapStyle"] = {version: 8, sources: {}, layers: []};
type ErrorHandler = (error: unknown) => void;

export interface MapsightMapProps extends Omit<MapProps, "mapStyle"> {
	/** Fallback when no visible Mapsight layer provides a base style. */
	mapStyle?: MapProps["mapStyle"];
	options?: MapLibreOptions;
	/** Rejected camera and cluster operations. Native map events are passed through separately. */
	onCommandError?: ErrorHandler;
}

const Source = memo(function Source({
	group,
	binding,
	onError,
}: {
	group: LayerGroup;
	binding: RefObject<MapLibreBinding | null>;
	onError: ErrorHandler;
}) {
	const ref = useRef<GeoJSONSourceRef>(null);
	const {id, source} = group;
	const layers = group.layers.map((layer) => (
		<Layer key={layer.id} {...layer} />
	));
	if (source.type === "raster") {
		return (
			<RasterSource
				id={id}
				tiles={source.tiles}
				url={source.url}
				tileSize={source.tileSize}
				minzoom={source.minzoom}
				maxzoom={source.maxzoom}
				attribution={source.attribution}
				scheme={source.scheme}
			>
				{layers}
			</RasterSource>
		);
	}

	function press(event: NativeSyntheticEvent<PressEventWithFeatures>) {
		const current = binding.current;
		if (!current) return;
		for (const {geometry, properties} of event.nativeEvent.features) {
			const cluster: unknown = properties?.cluster_id;
			if (
				source.type === "geojson" &&
				source.cluster &&
				typeof cluster === "number" &&
				geometry?.type === "Point" &&
				ref.current
			) {
				const [x, y] = geometry.coordinates;
				if (x === undefined || y === undefined) continue;
				event.stopPropagation();
				void current
					.expand(
						group.layerId,
						[x, y],
						ref.current.getClusterExpansionZoom(cluster),
					)
					.catch(onError);
				return;
			}
			if (current.edit(event.nativeEvent.lngLat, group, properties)) {
				event.stopPropagation();
				return;
			}
			const featureId: unknown = properties?.[featureIdProperty];
			if (
				typeof featureId === "string" &&
				current.press(group.layerId, featureId)
			) {
				event.stopPropagation();
				return;
			}
		}
	}

	return (
		<GeoJSONSource
			ref={ref}
			id={id}
			data={source.data}
			cluster={source.cluster}
			clusterRadius={source.clusterRadius}
			clusterMaxZoom={source.clusterMaxZoom}
			onPress={group.interactive ? press : undefined}
		>
			{layers}
		</GeoJSONSource>
	);
});

function cameraStop({center, ...rest}: CameraMove): CameraStop {
	return center ? {...rest, center} : rest;
}

const useMapsightStore = useStore.withTypes<MapsightUiStore>();

/** One native map per headless map controller. The host owns the store and Provider. */
export function MapsightMap({
	options,
	onCommandError = console.error,
	mapStyle = emptyStyle,
	onLayout,
	onPress,
	onRegionDidChange,
	onDidFinishLoadingMap,
	children,
	...props
}: MapsightMapProps) {
	const store = useMapsightStore();
	const [scene, setScene] = useState<Scene>({groups: []});
	const [limits, setLimits] = useState<Constraints>({});
	const binding = useRef<MapLibreBinding>(null);
	const size = useRef<Position>(null);
	const camera = useRef<CameraRef>(null);
	const pending = useRef<CameraMove>(null);
	const [initial, setInitial] = useState<CameraStop>();
	const onError = useCallbackRef(onCommandError);
	const ready = useRef(false);

	// The native camera can ignore imperative calls before the map has loaded.
	// Merge partial commands so an early zoom keeps the initial center.
	const move = useCallback(
		(next: CameraMove) => {
			if (!ready.current || !camera.current) {
				pending.current = {...pending.current, ...next};
				setInitial(cameraStop(pending.current));
				return;
			}
			pending.current = null;
			void camera.current.setStop(cameraStop(next)).catch(onError);
		},
		[onError],
	);
	const attach = useCallback(
		(ref: CameraRef | null) => {
			camera.current = ref;
			if (ref && pending.current) move(pending.current);
		},
		[move],
	);

	useLayoutEffect(() => {
		const current = bindMapLibre(
			store,
			{
				render: setScene,
				constrain: setLimits,
				move,
				resize() {
					if (size.current) binding.current?.reportSize(size.current);
				},
			},
			options,
		);
		binding.current = current;
		if (size.current) current.reportSize(size.current);
		return () => {
			current.dispose();
			binding.current = null;
			pending.current = null;
		};
	}, [store, options, move]);

	return (
		<NativeMap
			{...props}
			mapStyle={scene.styleUrl ?? mapStyle}
			onPress={
				options?.editor
					? (event) => {
							if (
								!binding.current?.edit(event.nativeEvent.lngLat)
							)
								onPress?.(event);
						}
					: onPress
			}
			onLayout={(event) => {
				const {width, height} = event.nativeEvent.layout;
				size.current = [width, height];
				binding.current?.reportSize(size.current);
				onLayout?.(event);
			}}
			onDidFinishLoadingMap={(event) => {
				ready.current = true;
				if (pending.current) move(pending.current);
				onDidFinishLoadingMap?.(event);
			}}
			onRegionDidChange={(event) => {
				if (ready.current)
					binding.current?.reportCamera(event.nativeEvent);
				onRegionDidChange?.(event);
			}}
		>
			<Camera ref={attach} initialViewState={initial} {...limits} />
			{children}
			{scene.groups.map((group) => (
				<Source
					key={group.id}
					group={group}
					binding={binding}
					onError={onError}
				/>
			))}
		</NativeMap>
	);
}
