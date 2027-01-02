import {BaseController} from "@/lib/base/controller";
import {
	ANIMATE,
	FIT_MAP_VIEW_TO_LAYER_FEATURE,
	FIT_MAP_VIEW_TO_LAYER_SOURCE_EXTENT,
	UPDATE_SIZE,
} from "@/lib/map/actions";
import {syncLayerVisibility} from "@/lib/map/lib/syncDependentLayerVisibility";
import type {LayerState, MapState, MapViewState} from "@/lib/map/state";
import {
	type MapExtent,
	calculateViewExtent,
	viewStateSelector,
} from "@/lib/map/state-selectors";
import type {Action, State} from "@/types";

export interface MapFitOptions {
	duration?: number;
	maxZoom?: number;
	minResolution?: number;
	padding?: number[];
	keepZoom?: boolean;
	skipIfInView?: boolean;
}

export type MapCommand =
	| {
			type: "animate";
			options: Pick<
				MapViewState,
				"center" | "zoom" | "resolution" | "rotation"
			> & {duration?: number};
	  }
	| {type: "fit"; bounds: number[]; options: MapFitOptions}
	| {
			type: "fitLayer";
			layerId: string;
			featureId?: string;
			options: MapFitOptions;
	  }
	| {type: "resize"};

function isExtent(value: unknown): value is MapExtent {
	return (
		Array.isArray(value) &&
		value.length === 4 &&
		value.every(Number.isFinite)
	);
}

/** EPSG:3857 resolution at zoom 0 for 256-pixel tiles, as in an OpenLayers view. */
const MAX_RESOLUTION = (2 * Math.PI * 6378137) / 256;

function deriveVisibleLayerIds(
	layers: Record<string, LayerState>,
	state: MapState,
): string[] {
	const view = viewStateSelector(state);
	const resolution = view?.resolution;
	// The stored zoom is rounded. Like OpenLayers, compare limits with the exact
	// zoom of the current resolution, so fractional zooms switch layers correctly.
	const zoom =
		typeof resolution === "number" &&
		Number.isFinite(resolution) &&
		resolution > 0
			? Math.log2(MAX_RESOLUTION / resolution)
			: view?.zoom;
	const viewport =
		view?.center && resolution && state.size
			? calculateViewExtent(
					view.center,
					resolution,
					view.rotation ?? 0,
					state.size,
				)
			: undefined;
	const ids: string[] = [];
	for (const [id, layer] of Object.entries(layers)) {
		const options = layer?.options;
		if (!layer || options?.visible === false) continue;
		const {minZoom, maxZoom, minResolution, maxResolution, extent} =
			options ?? {};
		if (
			zoom !== undefined &&
			((typeof minZoom === "number" && zoom <= minZoom) ||
				(typeof maxZoom === "number" && zoom > maxZoom))
		)
			continue;
		if (
			resolution !== undefined &&
			((typeof minResolution === "number" &&
				resolution < minResolution) ||
				(typeof maxResolution === "number" &&
					resolution >= maxResolution))
		)
			continue;
		if (
			viewport &&
			isExtent(extent) &&
			(extent[0] > viewport[2] ||
				extent[2] < viewport[0] ||
				extent[1] > viewport[3] ||
				extent[3] < viewport[1])
		)
			continue;
		ids.push(id);
	}
	return ids;
}

function sameStringArray(
	a: readonly string[] | undefined,
	b: readonly string[],
): boolean {
	if (!a || a.length !== b.length) {
		return false;
	}
	for (let i = 0; i < a.length; i += 1) {
		if (a[i] !== b[i]) {
			return false;
		}
	}
	return true;
}

/**
 * Renderer-agnostic map state controller with no OpenLayers dependency.
 *
 * Maintains layer state, dependent layer visibility (`visibleWhenLayerIds`),
 * and `visibleLayers` in Redux while emitting renderer events (`"animate"`,
 * `"fitLayerSource"`, `"fitLayerFeature"`) for native or custom map adapters.
 *
 * Use onCommand for typed callbacks after reduction. The original EventEmitter
 * events remain synchronous inside the reducer for existing integrations.
 */
export class HeadlessMapController extends BaseController<MapState> {
	/** Deliver commands after Redux has committed the action, so a renderer can
	 * read state and report the resulting camera even for instant transitions. */
	onCommand(listener: (command: MapCommand) => void): () => void {
		const pending: MapCommand[] = [];
		const enqueue = (command: MapCommand) => pending.push(command);
		const unsubscribe = this.subscribe(() => {
			if (!pending.length) return;
			for (const command of pending.splice(0)) listener(command);
		});
		this.on("command", enqueue);
		return () => {
			this.off("command", enqueue);
			unsubscribe();
			pending.length = 0;
		};
	}

	override reduce(
		state: MapState = {} as MapState,
		action: Action,
		globalState?: State,
	): MapState {
		if (action.type === ANIMATE) {
			this.emit("animate", action.options);
			const options = action.options as MapFitOptions & {
				bounds?: number[] | {getExtent(): number[]};
			};
			const {bounds, ...fitOptions} = options;
			this.emit(
				"command",
				bounds
					? {
							type: "fit",
							bounds: Array.isArray(bounds)
								? bounds
								: bounds.getExtent(),
							options: fitOptions,
						}
					: ({type: "animate", options} satisfies MapCommand),
			);
			return state;
		}

		if (
			action.type === FIT_MAP_VIEW_TO_LAYER_SOURCE_EXTENT ||
			action.type === FIT_MAP_VIEW_TO_LAYER_FEATURE
		) {
			const feature = action.type === FIT_MAP_VIEW_TO_LAYER_FEATURE;
			const path = action.path as string[] | undefined;
			const options = action.options as MapFitOptions | undefined;
			const featureId = action.featureId as string | undefined;
			this.emit(feature ? "fitLayerFeature" : "fitLayerSource", {
				path,
				options,
				...(feature && {featureId}),
			});
			if (path?.[0] === "layers" && path[1] !== undefined) {
				this.emit("command", {
					type: "fitLayer",
					layerId: path[1],
					featureId,
					options: options ?? {},
				} satisfies MapCommand);
			}
			return state;
		}

		if (action.type === UPDATE_SIZE) {
			this.emit("command", {type: "resize"} satisfies MapCommand);
			return state;
		}

		const next = super.reduce(state, action, globalState);
		if (!next?.layers) {
			return next;
		}

		const syncedLayers = syncLayerVisibility(next.layers, action);
		const nextVisibleLayers = deriveVisibleLayerIds(syncedLayers, next);

		if (
			syncedLayers === next.layers &&
			sameStringArray(next.visibleLayers, nextVisibleLayers)
		) {
			return next;
		}

		return {
			...next,
			layers: syncedLayers,
			visibleLayers: sameStringArray(
				next.visibleLayers,
				nextVisibleLayers,
			)
				? next.visibleLayers
				: nextVisibleLayers,
		};
	}
}
