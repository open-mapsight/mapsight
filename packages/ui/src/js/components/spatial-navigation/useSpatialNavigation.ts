import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useDispatch, useSelector, useStore} from "react-redux";

import type {ProjectionLike} from "ol/proj";

import {batchActions} from "redux-batched-actions";

import {
	deselectAll,
	selectExclusively,
} from "@mapsight/core/lib/feature-selections/actions";
import {createAllFeatureIdsSelector} from "@mapsight/core/lib/feature-selections/selectors";
import {
	createFilteredFeatureSourceSelector,
	getAllFeatures,
} from "@mapsight/core/lib/feature-sources/selectors";
import type {MapController} from "@mapsight/core/lib/map/controller";
import {
	type CompassPoint,
	type DirectionRequest,
	type MapCoordinate,
	NORTH_UP_CARDINAL,
	type ProjectedStop,
	type ScreenDirection,
	type SpatialNavigationOptions,
	type StackInfo,
	cycleStack,
	moveInDirection,
	nearestStop,
	projectStops,
	stackOfStop,
	stopsFromPointFeatures,
} from "@mapsight/core/lib/spatial-navigation/engine";
import type {EnhancedStore, State} from "@mapsight/core/types";

import {
	FEATURE_LIST,
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
	MAP,
} from "../../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
} from "../../config/feature/selections";
import getFeatureProperty from "../../helpers/get-feature-property";
import type {MapsightUiFeature, MapsightUiStore} from "../../types";
import useFeatureListFeatureSource from "../feature-list/hooks/useFeatureListFeatureSource";
import useSelectFeature from "../feature-list/hooks/useSelectFeature";
import {compassOfScreenDirection, useAnnouncements} from "./announcements";
import {
	type SpatialViewSnapshot,
	createToViewCoordinate,
	geodesicDistance,
	readSpatialViewSnapshot,
} from "./view-state";

export type SpatialNavigationSettings = {
	/** Feature source to explore. Defaults to the source of the feature list. */
	featureSourceId?: string;
	/**
	 * Layer that renders the source. No stop is visible while it is hidden,
	 * removed or outside its zoom range.
	 */
	layerId?: string;
	listControllerName?: string;
	featureSourcesControllerName?: string;
	featureSelectionsControllerName?: string;
	mapControllerName?: string;
	/** Selection that marks the current stop. Defaults to `preselect`, like list arrow keys. */
	cursorSelection?: string;
	/**
	 * Selection that also receives the current stop so it is visible: the
	 * default `highlight` draws the hover ring and tooltip on the map and
	 * highlights the list row. `null` only clears `highlight` on each move.
	 */
	markSelection?: string | null;
	/** Projection of the feature coordinates. Defaults to `EPSG:4326`. */
	dataProjection?: ProjectionLike;
	/**
	 * `"screen"` (default): arrow keys follow the screen, so a rotated map moves
	 * to what is visually up/right/down/left. `"map"`: arrow keys follow the
	 * compass (up = north) and are rotated into screen space.
	 */
	directionFrame?: "screen" | "map";
	/** Grow the viewport by this many pixels when deciding visibility. */
	viewportMargin?: number;
	options?: SpatialNavigationOptions;
	/** Override how the view is read (custom renderers, tests). */
	getViewState?: () => SpatialViewSnapshot | null;
};

type Snapshot = SpatialViewSnapshot & {
	/** Visible stops in the viewport. */
	stops: ProjectedStop[];
	/** View coordinates of every filtered point feature, visible or not. */
	coordinates: Map<string, MapCoordinate>;
};

type LastKnown = {id: string; coordinate: MapCoordinate; name: string};

const EMPTY_FEATURES: MapsightUiFeature[] = [];

export function featureName(feature: MapsightUiFeature | undefined) {
	if (!feature) {
		return undefined;
	}
	return String(
		(getFeatureProperty(feature, "listName") as string | null) ||
			(getFeatureProperty(feature, "name") as string | null) ||
			feature.id,
	);
}

function useExplorerFeatures(
	featureSourceId: string | undefined,
	listControllerName: string,
	featureSourcesControllerName: string,
): MapsightUiFeature[] {
	const {featureSource: listSource} = useFeatureListFeatureSource(
		listControllerName,
		featureSourcesControllerName,
	);
	const explicitSelector = useMemo(
		() =>
			featureSourceId
				? createFilteredFeatureSourceSelector(
						featureSourcesControllerName,
						featureSourceId,
					)
				: undefined,
		[featureSourceId, featureSourcesControllerName],
	);
	const explicitSource = useSelector((state: State) =>
		explicitSelector?.(state),
	);
	const source = featureSourceId ? explicitSource : listSource;
	return source
		? (getAllFeatures(source) as MapsightUiFeature[])
		: EMPTY_FEATURES;
}

export type SpatialNavigationController = ReturnType<
	typeof useSpatialNavigation
>;

/**
 * State and actions of the "Explore by direction" control. Reads the view
 * from OpenLayers at the time of each key press, so rotation, panning and
 * filtering are always taken into account.
 */
export default function useSpatialNavigation({
	featureSourceId,
	layerId,
	listControllerName = FEATURE_LIST,
	featureSourcesControllerName = FEATURE_SOURCES,
	featureSelectionsControllerName = FEATURE_SELECTIONS,
	mapControllerName = MAP,
	cursorSelection = FEATURE_SELECTION_PRESELECT,
	markSelection = FEATURE_SELECTION_HIGHLIGHT,
	dataProjection = "EPSG:4326",
	directionFrame = "screen",
	viewportMargin = 0,
	options,
	getViewState,
}: SpatialNavigationSettings = {}) {
	const store = useStore() as EnhancedStore;
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	const selectFeature = useSelectFeature();
	const containerRef = useRef<HTMLDivElement | null>(null);
	const texts = useAnnouncements();

	const features = useExplorerFeatures(
		featureSourceId,
		listControllerName,
		featureSourcesControllerName,
	);
	// Key handlers read the latest features; synced before the effects below.
	const featuresRef = useRef(features);
	useEffect(() => {
		featuresRef.current = features;
	}, [features]);
	const featuresById = useMemo(
		() => new Map(features.map((feature) => [String(feature.id), feature])),
		[features],
	);

	const activeIdsSelector = useMemo(
		() =>
			createAllFeatureIdsSelector(
				featureSelectionsControllerName,
				cursorSelection,
			),
		[featureSelectionsControllerName, cursorSelection],
	);
	const readActiveId = useCallback(() => {
		const id = activeIdsSelector(store.getState())[0];
		return id == null ? null : String(id);
	}, [activeIdsSelector, store]);
	const activeId = useSelector((state: State) => {
		const id = activeIdsSelector(state)[0];
		return id == null ? null : String(id);
	});

	// Re-render when the synced view, map size or layer visibility change.
	const mapState = useSelector(
		(state: State) =>
			state[mapControllerName] as
				| {
						view?: unknown;
						size?: unknown;
						layers?: Record<
							string,
							{options?: {visible?: boolean}} | undefined
						>;
						visibleLayers?: string[];
				  }
				| undefined,
	);
	const viewKey = mapState?.view;
	const sizeKey = mapState?.size;
	// The layers that the map draws. They say nothing about a custom view reader.
	const layer = layerId ? mapState?.layers?.[layerId] : undefined;
	const layerVisible =
		!layerId ||
		(layer?.options?.visible !== false &&
			(getViewState !== undefined ||
				(layer && mapState?.visibleLayers?.includes(layerId))));

	const readView = useCallback((): SpatialViewSnapshot | null => {
		if (getViewState) {
			return getViewState();
		}
		const controller = store.getController?.(mapControllerName) as
			MapController | undefined;
		return readSpatialViewSnapshot(controller?.getMap());
	}, [getViewState, mapControllerName, store]);

	const buildSnapshot = useCallback(
		(items: readonly MapsightUiFeature[]): Snapshot | null => {
			const viewSnapshot = readView();
			if (!viewSnapshot) {
				return null;
			}
			const inputs = stopsFromPointFeatures(
				items,
				createToViewCoordinate(dataProjection, viewSnapshot.projection),
			);
			return {
				...viewSnapshot,
				stops: layerVisible
					? projectStops(inputs, viewSnapshot.view, {viewportMargin})
					: [],
				coordinates: new Map(
					inputs.map((stop) => [String(stop.id), stop.coordinate]),
				),
			};
		},
		[dataProjection, layerVisible, readView, viewportMargin],
	);

	const snapshot = useMemo(
		() => buildSnapshot(features),
		// viewKey/sizeKey only trigger a fresh read of the live view
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[buildSnapshot, features, viewKey, sizeKey],
	);

	const lastKnownRef = useRef<LastKnown | null>(null);
	const remember = useCallback(
		(id: string, coordinate: MapCoordinate | undefined) => {
			if (coordinate) {
				lastKnownRef.current = {
					id,
					coordinate,
					name: featureName(featuresById.get(id)) ?? id,
				};
			}
		},
		[featuresById],
	);
	useEffect(() => {
		if (activeId) {
			remember(activeId, snapshot?.coordinates.get(activeId));
		}
	}, [activeId, remember, snapshot]);

	const nameOf = useCallback(
		(id: string) =>
			featureName(featuresById.get(id)) ??
			(lastKnownRef.current?.id === id ? lastKnownRef.current.name : id),
		[featuresById],
	);

	const [announcement, setAnnouncement] = useState("");
	const announce = useCallback((message: string) => {
		// Repeat identical messages by toggling a trailing no-break space, so the
		// live region content changes and assistive technology reads it again.
		setAnnouncement((previous) =>
			previous === message ? `${message}\u00A0` : message,
		);
	}, []);

	const choose = useCallback(
		(target: ProjectedStop) => {
			lastKnownRef.current = {
				id: target.id,
				coordinate: target.coordinate,
				name: nameOf(target.id),
			};
			const actions = [
				selectExclusively(
					featureSelectionsControllerName,
					cursorSelection,
					target.id,
				),
			];
			if (markSelection && markSelection !== cursorSelection) {
				actions.push(
					selectExclusively(
						featureSelectionsControllerName,
						markSelection,
						target.id,
					),
				);
			}
			if (
				cursorSelection !== FEATURE_SELECTION_HIGHLIGHT &&
				markSelection !== FEATURE_SELECTION_HIGHLIGHT
			) {
				// A stale mouse highlight elsewhere would contradict the cursor.
				actions.unshift(
					deselectAll(
						featureSelectionsControllerName,
						FEATURE_SELECTION_HIGHLIGHT,
					),
				);
			}
			dispatch(batchActions(actions));
		},
		[
			cursorSelection,
			dispatch,
			featureSelectionsControllerName,
			markSelection,
			nameOf,
		],
	);

	const navigationState = useCallback(
		(current: Snapshot) => {
			const id = readActiveId();
			const last = lastKnownRef.current;
			return {
				stops: current.stops,
				view: current.view,
				activeId: id,
				lastKnownCoordinate:
					(id && current.coordinates.get(id)) ||
					(id && last?.id === id ? last.coordinate : null),
				options,
			};
		},
		[options, readActiveId],
	);

	const move = useCallback(
		(direction: ScreenDirection) => {
			const current = buildSnapshot(featuresRef.current);
			if (!current) {
				announce(texts.notReadyAnnouncement());
				return;
			}
			const request: DirectionRequest =
				directionFrame === "map"
					? {cardinal: NORTH_UP_CARDINAL[direction]}
					: direction;
			const result = moveInDirection({
				...navigationState(current),
				direction: request,
			});
			const origin = texts.originText(result.origin, nameOf);
			const rotation = current.view.rotation;
			const screen = directionFrame === "screen" ? direction : undefined;
			if (result.type === "moved") {
				choose(result.target);
				announce(
					texts.moveAnnouncement({
						name: nameOf(result.target.id),
						origin,
						compass: result.compass,
						distance: geodesicDistance(
							result.origin.coordinate,
							result.target.coordinate,
							current.projection,
						),
						screen,
						rotation,
						visibleCount: result.visibleCount,
						stack: result.stack,
					}),
				);
			} else if (result.type === "empty") {
				const compass: CompassPoint =
					directionFrame === "screen"
						? compassOfScreenDirection(direction, rotation)
						: NORTH_UP_CARDINAL[direction];
				announce(
					texts.emptyAnnouncement({
						origin,
						compass,
						screen,
						rotation,
					}),
				);
			} else {
				announce(texts.noneVisibleAnnouncement());
			}
		},
		[
			announce,
			buildSnapshot,
			choose,
			directionFrame,
			nameOf,
			navigationState,
			texts,
		],
	);

	const nearest = useCallback(() => {
		const current = buildSnapshot(featuresRef.current);
		if (!current) {
			announce(texts.notReadyAnnouncement());
			return;
		}
		// Without the current stop, the search starts from the map centre.
		const result = nearestStop({
			stops: current.stops,
			view: current.view,
			options,
		});
		if (result.type === "none-visible") {
			announce(texts.noneVisibleAnnouncement());
			return;
		}
		choose(result.target);
		announce(
			texts.nearestAnnouncement({
				name: nameOf(result.target.id),
				origin: texts.originText(result.origin, nameOf),
				compass: result.compass,
				distance: result.compass
					? geodesicDistance(
							result.origin.coordinate,
							result.target.coordinate,
							current.projection,
						)
					: undefined,
				rotation: current.view.rotation,
				visibleCount: result.visibleCount,
				stack: result.stack,
			}),
		);
	}, [announce, buildSnapshot, choose, nameOf, options, texts]);

	const cycle = useCallback(
		(step: 1 | -1 = 1) => {
			const current = buildSnapshot(featuresRef.current);
			if (!current) {
				announce(texts.notReadyAnnouncement());
				return;
			}
			const result = cycleStack({...navigationState(current), step});
			if (result.type === "cycled") {
				choose(result.target);
				announce(
					texts.cycledAnnouncement(
						nameOf(result.target.id),
						result.stack,
					),
				);
			} else if (result.type === "single") {
				announce(
					texts.singleAnnouncement(nameOf(result.stack.ids[0]!)),
				);
			} else {
				nearest();
			}
		},
		[
			announce,
			buildSnapshot,
			choose,
			nameOf,
			navigationState,
			nearest,
			texts,
		],
	);

	const openDetails = useCallback(() => {
		const id = readActiveId();
		if (id && snapshot?.coordinates.has(id)) {
			dispatch(selectFeature(id));
		} else {
			nearest();
		}
	}, [dispatch, nearest, readActiveId, selectFeature, snapshot]);

	const activeInSource =
		activeId != null && !!snapshot?.coordinates.has(activeId);
	const activeVisible =
		activeId != null && !!snapshot?.stops.some((s) => s.id === activeId);
	const activeStack: StackInfo | undefined =
		activeId && snapshot && activeVisible
			? stackOfStop(snapshot.stops, activeId, options)
			: undefined;

	// Announce a filter that hides the current stop, but only while the user
	// works in this control: elsewhere it would be noise.
	const previousRef = useRef({id: activeId, inSource: activeInSource});
	useEffect(() => {
		const previous = previousRef.current;
		previousRef.current = {id: activeId, inSource: activeInSource};
		const container = containerRef.current;
		if (
			activeId &&
			previous.id === activeId &&
			previous.inSource &&
			!activeInSource &&
			container?.contains(container.ownerDocument.activeElement)
		) {
			announce(texts.hiddenAnnouncement(nameOf(activeId)));
		}
	}, [activeId, activeInSource, announce, nameOf, texts]);

	return {
		containerRef,
		ready: snapshot !== null,
		visibleCount: snapshot?.stops.length ?? 0,
		rotation: snapshot?.view.rotation ?? 0,
		directionFrame,
		activeId,
		// The last known name only changes with activeId or the snapshot, which
		// both re-render, so reading it here cannot go stale.
		// eslint-disable-next-line react-hooks/refs
		activeName: activeId ? nameOf(activeId) : null,
		activeVisible,
		activeStack,
		announcement,
		move,
		nearest,
		cycle,
		openDetails,
	};
}
