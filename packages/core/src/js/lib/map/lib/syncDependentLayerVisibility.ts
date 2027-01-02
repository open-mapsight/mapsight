import {ACTION_SET} from "@/lib/base/reducer";
import type {LayerState} from "@/lib/map/state";
import type {Action} from "@/types";

/** Apply a base-layer switch before evaluating dependent layers, for every renderer. */
export function syncLayerVisibility(
	layers: Record<string, LayerState>,
	action: Action,
) {
	const path: unknown = action.path;
	const selected =
		action.type === ACTION_SET &&
		action.value === true &&
		Array.isArray(path) &&
		path.length === 4 &&
		path[0] === "layers" &&
		typeof path[1] === "string" &&
		path[2] === "options" &&
		path[3] === "visible"
			? path[1]
			: undefined;
	return syncDependentLayerVisibility(
		layers,
		selected !== undefined && layers[selected]?.metaData?.isBaseLayer
			? selected
			: undefined,
	);
}

/**
 * Resolve the whole dependency chain in one reduction, in any declaration
 * order. Missing prerequisites and cycles cannot enable a layer.
 */
export function syncDependentLayerVisibility(
	layers: Record<string, LayerState>,
	selectedBase?: string,
): Record<string, LayerState> {
	let result = layers;
	const resolved = new Map<string, boolean>();
	function visible(id: string): boolean {
		const layer = Object.hasOwn(layers, id) && layers[id];
		if (!layer) return false;
		const cached = resolved.get(id);
		if (cached !== undefined) return cached;
		if (selectedBase !== undefined && layer.metaData?.isBaseLayer) {
			return id === selectedBase;
		}
		const required = layer.metaData?.visibleWhenLayerIds;
		if (!required?.length) return layer.options?.visible !== false;
		resolved.set(id, false);
		const value = required.every(visible);
		resolved.set(id, value);
		return value;
	}

	for (const [id, layer] of Object.entries(layers)) {
		if (
			!layer ||
			(!layer.metaData?.visibleWhenLayerIds?.length &&
				!(selectedBase !== undefined && layer.metaData?.isBaseLayer))
		)
			continue;
		const desired = visible(id);
		if (desired === layer.options?.visible) continue;
		if (result === layers) result = {...layers};
		result[id] = {
			...layer,
			options: {
				...layer.options,
				visible: desired,
			} as LayerState["options"],
		};
	}
	return result;
}
