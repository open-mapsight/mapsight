import {controlled, quiet, set} from "@mapsight/core/lib/base/actions";
import {selectExclusively} from "@mapsight/core/lib/feature-selections/actions";
import type {FeatureSelectionsState} from "@mapsight/core/lib/feature-selections/selectors";
import {load} from "@mapsight/core/lib/feature-sources/actions";
import {
	createFilteredFeatureSourceSelector,
	hasFeatureSourceLoadError,
} from "@mapsight/core/lib/feature-sources/selectors";
import {
	HeadlessMapController,
	type MapCommand,
} from "@mapsight/core/lib/map/headless-controller";
import type {FeatureInteractionName} from "@mapsight/core/lib/map/lib/featureInteractionNames";
import {
	type LayerState,
	type MapState,
	type MapViewState,
	isVectorFeatureSource,
} from "@mapsight/core/lib/map/state";
import {viewStateSelector} from "@mapsight/core/lib/map/state-selectors";
import type {EnhancedStore, Feature, State} from "@mapsight/core/types";

import {
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
	MAP,
} from "./config/constants/controllers";
import {mapExtentFromFeatures} from "./helpers/geo";

export interface RenderLayer {
	id: string;
	definition: LayerState;
	/** Filtered GeoJSON. Undefined for non-feature layers. */
	features?: readonly Feature[];
	selections?: FeatureSelectionsState;
}

export interface MapRenderer {
	render(layers: readonly RenderLayer[]): void;
	view(view: MapViewState, previous?: MapViewState): void;
	command(command: Exclude<MapCommand, {type: "fitLayer"}>): void;
}

const empty: readonly Feature[] = [];

function layerReader(id: string, definition: LayerState, mapName: string) {
	const source = definition.options?.source;
	const options = isVectorFeatureSource(source) ? source.options : undefined;
	const sourceId = options?.featureSourceId;
	const controller = options?.featureSourcesControllerName ?? FEATURE_SOURCES;
	const selectionController =
		options?.featureSelectionsControllerName ?? FEATURE_SELECTIONS;
	const selectSource = sourceId
		? createFilteredFeatureSourceSelector(controller, sourceId, mapName)
		: undefined;
	let requested = false;
	let layer: RenderLayer = {id, definition};
	let byId: Record<string, Feature> | undefined;
	return {
		definition,
		selectionController,
		read(
			state: State,
			request: (controller: string, sourceId: string) => void,
		) {
			if (!selectSource || !sourceId) return layer;
			const data = selectSource(state);
			if (
				data &&
				!data.data &&
				!data.isLoading &&
				!hasFeatureSourceLoadError(data)
			) {
				if (!requested) request(controller, sourceId);
				requested = true;
			} else requested = false;
			const features = data?.data?.features ?? empty;
			const selections = state[selectionController] as
				FeatureSelectionsState | undefined;
			byId = data?.featuresById;
			if (
				features !== layer.features ||
				selections !== layer.selections
			) {
				layer = {id, definition, features, selections};
			}
			return layer;
		},
		features() {
			return layer.features;
		},
		feature(featureId: string) {
			return byId
				? Object.hasOwn(byId, featureId)
					? byId[featureId]
					: undefined
				: layer.features?.find(
						(feature) => String(feature.id) === featureId,
					);
		},
	};
}

/**
 * Bind one renderer to a headless map. Store-driven moves and renderer samples
 * travel in opposite directions. Disposing releases every listener, even if a
 * source is still loading. The store continues to own refresh and caching.
 */
export function bindMapRenderer(
	store: EnhancedStore,
	renderer: MapRenderer,
	mapName: string = MAP,
) {
	const controller = store.getController(mapName);
	if (!(controller instanceof HeadlessMapController))
		throw new TypeError("Expected a HeadlessMapController");
	const map: HeadlessMapController = controller;
	let disposed = false;
	let readers = new Map<string, ReturnType<typeof layerReader>>();
	let layers: readonly RenderLayer[] | undefined;
	let hover:
		| {
				layerId: string;
				controller: string;
				selection: string;
				featureId: string;
		  }
		| undefined;
	/** The pointer cannot leave a layer that is gone, so take its hover back. */
	function clearHover() {
		if (!hover) return;
		const {controller, selection, featureId} = hover;
		hover = undefined;
		const selections = store.getState()[controller] as
			FeatureSelectionsState | undefined;
		const ids = selections?.[selection]?.features;
		if (ids?.length === 1 && ids[0] === featureId)
			store.dispatch(quiet(selectExclusively(controller, selection, [])));
	}
	function render() {
		if (disposed) return;
		const state = store.getState();
		const {visibleLayers, layers: definitions} = map.getState();
		const nextReaders = new Map<string, ReturnType<typeof layerReader>>();
		const requests: [string, string][] = [];
		const request = (controller: string, id: string) =>
			requests.push([controller, id]);
		const next: RenderLayer[] = [];
		for (const id of visibleLayers ?? []) {
			const definition = definitions[id];
			if (!definition) continue;
			const cached = readers.get(id);
			const reader =
				cached?.definition === definition
					? cached
					: layerReader(id, definition, mapName);
			nextReaders.set(id, reader);
			next.push(reader.read(state, request));
		}
		readers = nextReaders;
		if (
			next.length !== layers?.length ||
			next.some((layer, index) => layers?.[index] !== layer)
		) {
			layers = next;
			renderer.render(next);
		}
		if (hover && !nextReaders.has(hover.layerId)) clearHover();
		for (const [controller, id] of requests) {
			if (!disposed) store.dispatch(load(controller, id));
		}
	}

	const stopLayers = store.subscribe(render);
	const stopView = map.observeUncontrolled(
		(state) => viewStateSelector(state as MapState),
		(view, previous) => {
			if (view) renderer.view(view, previous);
		},
	);
	/** Layers outside their zoom, resolution or extent limits, or hidden, have
	 * no cached reader but can still be fitted from loaded source data. */
	function fitReader(layerId: string) {
		const cached = readers.get(layerId);
		if (cached) return cached;
		const definition = map.getState().layers?.[layerId];
		if (!definition) return undefined;
		const reader = layerReader(layerId, definition, mapName);
		reader.read(store.getState(), () => undefined);
		return reader;
	}
	const stopCommands = map.onCommand((command) => {
		if (command.type !== "fitLayer") {
			renderer.command(command);
			return;
		}
		const {layerId, featureId, options} = command;
		const reader = fitReader(layerId);
		const feature =
			featureId === undefined ? undefined : reader?.feature(featureId);
		const features =
			featureId === undefined ? reader?.features() : feature && [feature];
		const bounds = features && mapExtentFromFeatures(features);
		if (bounds) renderer.command({type: "fit", bounds, options});
	});
	function dispose() {
		if (disposed) return;
		disposed = true;
		stopLayers();
		stopView();
		stopCommands();
		clearHover();
		readers.clear();
		layers = undefined;
	}

	try {
		const initial = viewStateSelector(map.getState());
		if (initial) renderer.view(initial);
		render();
	} catch (error) {
		dispose();
		throw error;
	}

	return {
		dispose,
		reportView(view: MapViewState) {
			if (disposed) return;
			const current = viewStateSelector(map.getState());
			store.dispatch(
				quiet(
					controlled(set([mapName, "view"], {...current, ...view})),
				),
			);
		},
		reportSize(size: [number, number]) {
			if (disposed) return;
			const current = map.getState().size;
			if (current?.[0] !== size[0] || current[1] !== size[1]) {
				store.dispatch(quiet(controlled(set([mapName, "size"], size))));
			}
		},
		/** A missing feature id clears the configured interaction selection. */
		interact(
			layerId: string,
			interaction: FeatureInteractionName,
			featureId?: string,
		) {
			const reader = readers.get(layerId);
			const selection =
				reader?.definition.options?.selections?.[interaction];
			if (!reader || !selection) return false;
			const feature =
				featureId === undefined ? undefined : reader.feature(featureId);
			if (
				featureId !== undefined &&
				(!feature || feature.properties?.selectable === false)
			)
				return false;
			const controller = reader.selectionController;
			if (interaction === "mouseover")
				hover =
					featureId === undefined
						? undefined
						: {layerId, controller, selection, featureId};
			const selections = store.getState()[controller] as
				FeatureSelectionsState | undefined;
			const ids = selections?.[selection]?.features ?? [];
			if (
				featureId === undefined
					? ids.length === 0
					: ids.length === 1 && ids[0] === featureId
			)
				return true;
			const action = selectExclusively(
				controller,
				selection,
				featureId ?? [],
			);
			store.dispatch(
				interaction === "mouseover" ? quiet(action) : action,
			);
			return true;
		},
	};
}

export type MapRendererBinding = ReturnType<typeof bindMapRenderer>;
