import {BaseController} from "@/lib/base/controller";
import {
	ANIMATE,
	FIT_MAP_VIEW_TO_LAYER_FEATURE,
	FIT_MAP_VIEW_TO_LAYER_SOURCE_EXTENT,
} from "@/lib/map/actions";
import {syncDependentLayerVisibility} from "@/lib/map/lib/syncDependentLayerVisibility";
import type {LayerState, MapState} from "@/lib/map/types";
import type {Action, State} from "@/types";

function deriveVisibleLayerIds(
	layers: Record<string, LayerState> | undefined,
): string[] {
	if (!layers) {
		return [];
	}

	const ids: string[] = [];
	for (const [id, layer] of Object.entries(layers)) {
		if (layer?.options?.visible === true) {
			ids.push(id);
		}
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
 * Unlike the OpenLayers `MapController`, `visibleLayers` lists every layer with
 * `options.visible` set; it cannot leave out layers that render nothing at the
 * current resolution or extent. Events are emitted synchronously from the
 * reducer, so listeners must not dispatch synchronously.
 */
export class HeadlessMapController extends BaseController<MapState> {
	override reduce(
		state: MapState = {} as MapState,
		action: Action,
		globalState?: State,
	): MapState {
		if (action.type === ANIMATE) {
			this.emit("animate", action.options);
			return state;
		}

		if (action.type === FIT_MAP_VIEW_TO_LAYER_SOURCE_EXTENT) {
			this.emit("fitLayerSource", {
				path: action.path,
				options: action.options,
			});
			return state;
		}

		if (action.type === FIT_MAP_VIEW_TO_LAYER_FEATURE) {
			this.emit("fitLayerFeature", {
				path: action.path,
				featureId: action.featureId,
				options: action.options,
			});
			return state;
		}

		const next = super.reduce(state, action, globalState);
		if (!next?.layers) {
			return next;
		}

		const syncedLayers = syncDependentLayerVisibility(next.layers);
		const nextVisibleLayers = deriveVisibleLayerIds(syncedLayers);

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
