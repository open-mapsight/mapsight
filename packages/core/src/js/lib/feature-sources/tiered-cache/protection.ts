import type {FeatureSelectionsState} from "@/lib/feature-selections/selectors";
import {hasFeatureSourceLocalEdits} from "@/lib/feature-sources/selectors";
import type {
	FeatureSourceProtectionReason,
	ProtectSourceResolver,
	ProtectedFeatureSources,
} from "@/lib/feature-sources/tiered-cache/types";
import type {FeatureSourcesState} from "@/lib/feature-sources/types";
import type {ListState} from "@/lib/list/types";
import type {LayerState, MapState} from "@/lib/map/state";
import type {FeatureId, State} from "@/types";

export type CollectProtectedSourcesOptions = {
	featureSourcesControllerName?: string;
	mapControllerNames?: readonly string[];
	selectionControllerNames?: readonly string[];
	listControllerNames?: readonly string[];
	pinnedSourceIds?: Iterable<string>;
	dependencies?: Readonly<Record<string, readonly string[]>>;
	getProtectedSourceIds?: ProtectSourceResolver;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addReason(
	map: ProtectedFeatureSources,
	sourceId: string,
	reason: FeatureSourceProtectionReason,
): void {
	if (!sourceId) {
		return;
	}
	let reasons = map.get(sourceId);
	if (!reasons) {
		reasons = new Set();
		map.set(sourceId, reasons);
	}
	reasons.add(reason);
}

function isMapLikeSlice(value: unknown): value is MapState {
	return isRecord(value) && isRecord(value.layers);
}

function extractVectorFeatureSourceRef(layer: LayerState | undefined): {
	featureSourceId: string;
	featureSourcesControllerName: string;
} | null {
	const source = layer?.options?.source;
	if (!isRecord(source) || source.type !== "VectorFeatureSource") {
		return null;
	}
	const opts = source.options;
	if (!isRecord(opts)) {
		return null;
	}
	const featureSourceId = opts.featureSourceId;
	if (typeof featureSourceId !== "string" || featureSourceId.length === 0) {
		return null;
	}
	const featureSourcesControllerName =
		typeof opts.featureSourcesControllerName === "string" &&
		opts.featureSourcesControllerName.length > 0
			? opts.featureSourcesControllerName
			: "featureSources";
	return {featureSourceId, featureSourcesControllerName};
}

function collectVisibleMapSources(
	state: State,
	controllerName: string,
	mapControllerNames: readonly string[] | undefined,
	protectedMap: ProtectedFeatureSources,
): void {
	const sliceNames =
		mapControllerNames ??
		Object.keys(state).filter((key) => isMapLikeSlice(state[key]));

	for (const sliceName of sliceNames) {
		const slice = state[sliceName];
		if (!isMapLikeSlice(slice)) {
			continue;
		}
		const visibleSet = new Set<string>(
			Array.isArray(slice.visibleLayers) ? slice.visibleLayers : [],
		);
		for (const [layerId, layer] of Object.entries(slice.layers)) {
			if (!layer) {
				continue;
			}
			const isVisible =
				visibleSet.has(layerId) || layer.options?.visible === true;
			if (!isVisible) {
				continue;
			}
			const ref = extractVectorFeatureSourceRef(layer);
			if (ref && ref.featureSourcesControllerName === controllerName) {
				addReason(protectedMap, ref.featureSourceId, "visible");
			}
		}
	}
}

function collectSelectedFeatureIds(
	state: State,
	selectionControllerNames: readonly string[] | undefined,
): Set<FeatureId> {
	const selectedIds = new Set<FeatureId>();
	const sliceNames = selectionControllerNames ?? ["featureSelections"];

	for (const sliceName of sliceNames) {
		const slice = state[sliceName] as FeatureSelectionsState | undefined;
		if (!isRecord(slice)) {
			continue;
		}
		for (const selection of Object.values(slice)) {
			if (!isRecord(selection) || !Array.isArray(selection.features)) {
				continue;
			}
			for (const featureId of selection.features) {
				if (typeof featureId === "string" && featureId.length > 0) {
					selectedIds.add(featureId);
				}
			}
		}
	}
	return selectedIds;
}

function collectSelectedSources(
	state: State,
	sources: FeatureSourcesState,
	selectionControllerNames: readonly string[] | undefined,
	protectedMap: ProtectedFeatureSources,
): void {
	const selectedIds = collectSelectedFeatureIds(
		state,
		selectionControllerNames,
	);
	if (selectedIds.size === 0) {
		return;
	}
	for (const [sourceId, source] of Object.entries(sources)) {
		if (!source || !source.data) {
			continue;
		}
		const byId = source.featuresById;
		if (byId) {
			for (const featureId of selectedIds) {
				if (Object.hasOwn(byId, featureId)) {
					addReason(protectedMap, sourceId, "selected");
					break;
				}
			}
			continue;
		}
		if (source.ids) {
			for (const featureId of source.ids) {
				if (selectedIds.has(featureId)) {
					addReason(protectedMap, sourceId, "selected");
					break;
				}
			}
		}
	}
}

function collectListedSources(
	state: State,
	listControllerNames: readonly string[] | undefined,
	protectedMap: ProtectedFeatureSources,
): void {
	const sliceNames = listControllerNames ?? ["list"];
	for (const sliceName of sliceNames) {
		const slice = state[sliceName] as ListState | undefined;
		if (!isRecord(slice)) {
			continue;
		}
		if (
			slice.visible !== false &&
			typeof slice.featureSource === "string" &&
			slice.featureSource.length > 0
		) {
			addReason(protectedMap, slice.featureSource, "listed");
		}
	}
}

/**
 * Computes the cycle-safe transitive protection set of feature source ids that
 * MUST NOT be evicted from Redux:
 * - Visible map layers (`visibleLayers` and `layer.options.visible === true`)
 * - Active feature selections (`featureSelections`)
 * - Active feature list (`list.featureSource`)
 * - In-flight loading sources (`isLoading`)
 * - Locally edited sources (`hasFeatureSourceLocalEdits`)
 * - Explicitly pinned sources (`pin()`)
 * - Host-provided custom protections (`getProtectedSourceIds`)
 * - Transitive `combined` source members and declared `dependencies`
 */
export function collectProtectedFeatureSources(
	state: State,
	options: CollectProtectedSourcesOptions = {},
): ProtectedFeatureSources {
	const controllerName =
		options.featureSourcesControllerName ?? "featureSources";
	const sources = (state[controllerName] ?? {}) as FeatureSourcesState;
	const protectedMap: ProtectedFeatureSources = new Map();

	collectVisibleMapSources(
		state,
		controllerName,
		options.mapControllerNames,
		protectedMap,
	);
	collectSelectedSources(
		state,
		sources,
		options.selectionControllerNames,
		protectedMap,
	);
	collectListedSources(state, options.listControllerNames, protectedMap);

	for (const [sourceId, source] of Object.entries(sources)) {
		if (!source) {
			continue;
		}
		if (source.isLoading) {
			addReason(protectedMap, sourceId, "loading");
		}
		if (hasFeatureSourceLocalEdits(source)) {
			addReason(protectedMap, sourceId, "edited");
		}
	}

	if (options.pinnedSourceIds) {
		for (const sourceId of options.pinnedSourceIds) {
			addReason(protectedMap, sourceId, "pinned");
		}
	}

	if (options.getProtectedSourceIds) {
		for (const sourceId of options.getProtectedSourceIds(
			state,
			controllerName,
		)) {
			addReason(protectedMap, sourceId, "custom");
		}
	}

	// Cycle-safe transitive closure over combined members and declared dependencies.
	const queue = [...protectedMap.keys()];
	const expanded = new Set<string>(queue);

	while (queue.length > 0) {
		const currentId = queue.shift();
		if (!currentId) {
			continue;
		}
		const source = sources[currentId];
		if (
			source?.type === "combined" &&
			Array.isArray(source.featureSourceNames)
		) {
			for (const memberId of source.featureSourceNames) {
				addReason(protectedMap, memberId, "combined-member");
				if (!expanded.has(memberId)) {
					expanded.add(memberId);
					queue.push(memberId);
				}
			}
		}

		const deps = options.dependencies?.[currentId];
		if (deps) {
			for (const depId of deps) {
				addReason(protectedMap, depId, "dependency");
				if (!expanded.has(depId)) {
					expanded.add(depId);
					queue.push(depId);
				}
			}
		}
	}

	return protectedMap;
}
