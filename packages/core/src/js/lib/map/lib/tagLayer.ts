import type BaseLayer from "ol/layer/Base";

import type {BaseController} from "@/lib/base/controller";
import type {MapController} from "@/lib/map/controller";
import type {MapState} from "@/lib/map/types";

type LayerTags = {
	controller: BaseController<MapState>;
	id: string;
	group: string | undefined;
};

const layerTags = new WeakMap<BaseLayer, LayerTags>();

export function getGroupForLayer(layer: BaseLayer): string | undefined {
	return layerTags.get(layer)?.group;
}

export function getIdForLayer(layer: BaseLayer): string | undefined {
	return layerTags.get(layer)?.id;
}

export function getControllerForLayer(
	layer: BaseLayer,
): MapController | undefined {
	return layerTags.get(layer)?.controller as MapController | undefined;
}

export function tagLayer(
	layer: BaseLayer,
	controller: BaseController<MapState>,
	id: string,
	group: string | undefined = undefined,
) {
	layerTags.set(layer, {controller, id, group});
}
