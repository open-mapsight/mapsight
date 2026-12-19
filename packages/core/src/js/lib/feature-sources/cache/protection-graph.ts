import {
	type FeatureSelectionsState,
	getFilteredFeatures,
} from "@/lib/feature-selections/selectors";
import {buildDocumentCacheKey} from "@/lib/feature-sources/cache/build-cache-key";
import {
	hasFeatureSourceFeatureId,
	hasFeatureSourceLocalEdits,
} from "@/lib/feature-sources/selectors";
import type {
	FeatureSourceState,
	FeatureSourcesState,
} from "@/lib/feature-sources/types";
import type {State} from "@/types";

export type ProtectionReason =
	| "selected"
	| "deep-link"
	| "visible"
	| "listed"
	| "tag-filter"
	| "combined-member"
	| "dependency"
	| "module-keep"
	| "loading"
	| "edited"
	| "pinned";

/**
 * Source id -> related source ids. A bare string value is treated as a single
 * related id, never as an iterable of characters.
 */
export type StringRelationMap =
	| ReadonlyMap<string, string | Iterable<string>>
	| Readonly<Record<string, string | Iterable<string> | undefined>>;

export type StringMapping =
	ReadonlyMap<string, string> | Readonly<Record<string, string | undefined>>;

/**
 * Direct protection inputs accept either an iterable of source ids or a bare
 * string, which is treated as a single source id.
 */
export type ProtectionGraphInput = {
	selected?: string | Iterable<string>;
	deepLink?: string | Iterable<string>;
	visible?: string | Iterable<string>;
	listed?: string | Iterable<string>;
	tagFilter?: string | Iterable<string>;
	moduleKeep?: string | Iterable<string>;
	loading?: string | Iterable<string>;
	edited?: string | Iterable<string>;
	pinned?: string | Iterable<string>;
	/** Combined feature source id -> member feature source ids. */
	combinedMembers?: StringRelationMap;
	/** Source id -> dependency source ids. */
	dependencies?: StringRelationMap;
	/**
	 * Optional mapping from feature source id to URL-keyed document cache key.
	 * When omitted, each protected source id maps to itself in `protectedCacheKeys`.
	 * When provided, aliases sharing one URL map onto the same cache key.
	 */
	sourceToCacheKey?: StringMapping;
};

export type ProtectionGraphResult = {
	protectedSourceIds: Set<string>;
	protectedCacheKeys: Set<string>;
	reasonsBySourceId: Map<string, Set<ProtectionReason>>;
	reasonsByCacheKey: Map<string, Set<ProtectionReason>>;
};

export type CollectProtectedSourcesFromStateOptions = {
	/** Feature sources controller slice key in Redux state. Defaults to `"featureSources"`. */
	featureSourcesControllerName?: string;
	/** Map controller slice key(s) in Redux state. Defaults to `"map"`. */
	mapControllerName?: string | Iterable<string>;
	/** Feature selections controller slice key(s) in Redux state. Defaults to `"featureSelections"`. */
	featureSelectionsControllerName?: string | Iterable<string>;
	/** List controller slice key(s) in Redux state. Defaults to `"list"`. */
	listControllerName?: string | Iterable<string>;
	/** Revision token passed to `buildDocumentCacheKey` for URL-backed sources. */
	featureSourceRevision?: string;
	selected?: string | Iterable<string>;
	deepLink?: string | Iterable<string>;
	visible?: string | Iterable<string>;
	listed?: string | Iterable<string>;
	tagFilter?: string | Iterable<string>;
	moduleKeep?: string | Iterable<string>;
	loading?: string | Iterable<string>;
	edited?: string | Iterable<string>;
	pinned?: string | Iterable<string>;
	combinedMembers?: StringRelationMap;
	dependencies?: StringRelationMap;
	sourceToCacheKey?: StringMapping;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isReadonlyMap<K, V>(
	value: ReadonlyMap<K, V> | Readonly<Record<string, V | undefined>>,
): value is ReadonlyMap<K, V> {
	return value instanceof Map;
}

/**
 * Treat a bare string as one identifier instead of iterating its characters
 * (strings are `Iterable<string>` too).
 */
function toStringIterable(
	value: string | Iterable<string> | null | undefined,
): Iterable<string> {
	if (value == null) {
		return [];
	}
	return typeof value === "string" ? [value] : value;
}

function getRelatedIds(
	relation: StringRelationMap | undefined,
	id: string,
): Iterable<string> {
	if (!relation) {
		return [];
	}
	if (isReadonlyMap(relation)) {
		return toStringIterable(relation.get(id));
	}
	if (Object.hasOwn(relation, id)) {
		return toStringIterable(relation[id]);
	}
	return [];
}

function getMappedKey(mapping: StringMapping, id: string): string | undefined {
	if (isReadonlyMap(mapping)) {
		return mapping.get(id);
	}
	if (Object.hasOwn(mapping, id)) {
		return mapping[id];
	}
	return undefined;
}

function toControllerNames(
	value: string | Iterable<string> | undefined,
	defaultName: string,
): string[] {
	if (value === undefined) {
		return [defaultName];
	}
	if (typeof value === "string") {
		return [value];
	}
	return [...value];
}

function mergeRelationMaps(
	base: Map<string, Set<string>>,
	extra: StringRelationMap | undefined,
): void {
	if (!extra) {
		return;
	}
	const entries: Iterable<[string, string | Iterable<string> | undefined]> =
		isReadonlyMap(extra) ? extra.entries() : Object.entries(extra);
	for (const [sourceId, targets] of entries) {
		if (!sourceId || !targets) {
			continue;
		}
		let set = base.get(sourceId);
		if (!set) {
			set = new Set<string>();
			base.set(sourceId, set);
		}
		for (const target of toStringIterable(targets)) {
			if (target) {
				set.add(target);
			}
		}
	}
}

function sourceHasFeatureId(
	source: FeatureSourceState,
	featureId: string,
): boolean {
	if (source.featuresById && Object.hasOwn(source.featuresById, featureId)) {
		return true;
	}
	return hasFeatureSourceFeatureId(source, featureId);
}

function collectSelectedSourceIds(
	sources: FeatureSourcesState,
	selections: FeatureSelectionsState,
	out: Set<string>,
): void {
	const selectedFeatureIds = new Set<string>();

	for (const selection of Object.values(selections)) {
		if (!isRecord(selection) || !Array.isArray(selection.features)) {
			continue;
		}
		const activeFeatures = getFilteredFeatures(selection);
		if (!activeFeatures) {
			continue;
		}
		for (const featureId of activeFeatures) {
			if (typeof featureId === "string" && featureId.length > 0) {
				selectedFeatureIds.add(featureId);
			}
		}
	}

	if (selectedFeatureIds.size === 0) {
		return;
	}

	const entries = Object.entries(sources);
	for (const featureId of selectedFeatureIds) {
		let matchedNonCombined = false;
		const matchedCombined: string[] = [];

		for (const [sourceId, source] of entries) {
			if (!isRecord(source) || !sourceHasFeatureId(source, featureId)) {
				continue;
			}
			if (source.type === "combined") {
				matchedCombined.push(sourceId);
			} else {
				out.add(sourceId);
				matchedNonCombined = true;
			}
		}

		if (!matchedNonCombined) {
			for (const combinedId of matchedCombined) {
				out.add(combinedId);
			}
		}
	}
}

function collectVisibleLayerSourceIds(
	mapState: Record<string, unknown>,
	featureSourcesControllerName: string,
	out: Set<string>,
): void {
	const layers = isRecord(mapState.layers) ? mapState.layers : undefined;
	if (!layers) {
		return;
	}

	const visibleLayerIds = new Set<string>();
	if (Array.isArray(mapState.visibleLayers)) {
		for (const layerId of mapState.visibleLayers) {
			if (typeof layerId === "string" && layerId.length > 0) {
				visibleLayerIds.add(layerId);
			}
		}
	}

	for (const [layerId, layer] of Object.entries(layers)) {
		if (!isRecord(layer)) {
			continue;
		}
		const options = isRecord(layer.options) ? layer.options : undefined;
		// Match core semantics: a layer is visible unless `options.visible` is
		// explicitly `false` (an omitted flag means visible, see
		// `deriveVisibleLayerIds` in the headless map controller). Zoom, resolution,
		// and extent limits are intentionally ignored so protection errs on the
		// conservative side, and `visibleLayers` can only add protection.
		const isVisible =
			options?.visible !== false || visibleLayerIds.has(layerId);
		if (!isVisible) {
			continue;
		}
		const source = isRecord(options?.source) ? options.source : undefined;
		if (!source || source.type !== "VectorFeatureSource") {
			continue;
		}
		const sourceOptions = isRecord(source.options)
			? source.options
			: undefined;
		if (!sourceOptions) {
			continue;
		}
		const controllerName = sourceOptions.featureSourcesControllerName;
		if (
			typeof controllerName === "string" &&
			controllerName.length > 0 &&
			controllerName !== featureSourcesControllerName
		) {
			continue;
		}
		const featureSourceId = sourceOptions.featureSourceId;
		if (typeof featureSourceId === "string" && featureSourceId.length > 0) {
			out.add(featureSourceId);
		}
	}
}

/**
 * Compute the cycle-safe transitive protection closure over feature sources and
 * project it onto document cache keys.
 *
 * Protection flows recursively through `combinedMembers` (`"combined-member"`)
 * and `dependencies` (`"dependency"`) before mapping source ids onto URL-keyed
 * document cache keys.
 */
export function computeProtectedSources(
	input: ProtectionGraphInput,
): ProtectionGraphResult {
	const reasonsBySourceId = new Map<string, Set<ProtectionReason>>();
	const enqueued = new Set<string>();
	const queue: string[] = [];

	function addReason(sourceId: string, reason: ProtectionReason): void {
		if (!sourceId) {
			return;
		}
		let reasons = reasonsBySourceId.get(sourceId);
		if (!reasons) {
			reasons = new Set<ProtectionReason>();
			reasonsBySourceId.set(sourceId, reasons);
		}
		reasons.add(reason);

		if (!enqueued.has(sourceId)) {
			enqueued.add(sourceId);
			queue.push(sourceId);
		}
	}

	const directBuckets: Array<
		readonly [string | Iterable<string> | undefined, ProtectionReason]
	> = [
		[input.selected, "selected"],
		[input.deepLink, "deep-link"],
		[input.visible, "visible"],
		[input.listed, "listed"],
		[input.tagFilter, "tag-filter"],
		[input.moduleKeep, "module-keep"],
		[input.loading, "loading"],
		[input.edited, "edited"],
		[input.pinned, "pinned"],
	];

	for (const [ids, reason] of directBuckets) {
		for (const id of toStringIterable(ids)) {
			addReason(id, reason);
		}
	}

	for (let i = 0; i < queue.length; i += 1) {
		const current = queue[i]!;
		for (const memberId of getRelatedIds(input.combinedMembers, current)) {
			addReason(memberId, "combined-member");
		}
		for (const dependencyId of getRelatedIds(input.dependencies, current)) {
			addReason(dependencyId, "dependency");
		}
	}

	const protectedSourceIds = new Set<string>(reasonsBySourceId.keys());
	const protectedCacheKeys = new Set<string>();
	const reasonsByCacheKey = new Map<string, Set<ProtectionReason>>();
	const mapping = input.sourceToCacheKey;

	for (const [sourceId, sourceReasons] of reasonsBySourceId) {
		const cacheKey = mapping ? getMappedKey(mapping, sourceId) : sourceId;
		if (!cacheKey) {
			continue;
		}
		protectedCacheKeys.add(cacheKey);
		let keyReasons = reasonsByCacheKey.get(cacheKey);
		if (!keyReasons) {
			keyReasons = new Set<ProtectionReason>();
			reasonsByCacheKey.set(cacheKey, keyReasons);
		}
		for (const reason of sourceReasons) {
			keyReasons.add(reason);
		}
	}

	return {
		protectedSourceIds,
		protectedCacheKeys,
		reasonsBySourceId,
		reasonsByCacheKey,
	};
}

/**
 * Pure state-extraction helper that collects active feature-source protections
 * from a Mapsight Redux `State` (visible map layers, active selections, loading
 * sources, locally edited sources, active lists, and combined source bindings)
 * and merges optional host-provided protection inputs.
 */
export function collectProtectedSourcesFromState(
	state: State | null | undefined,
	options: CollectProtectedSourcesFromStateOptions = {},
): ProtectionGraphResult {
	const featureSourcesControllerName =
		options.featureSourcesControllerName ?? "featureSources";
	const mapControllerNames = toControllerNames(
		options.mapControllerName,
		"map",
	);
	const selectionControllerNames = toControllerNames(
		options.featureSelectionsControllerName,
		"featureSelections",
	);
	const listControllerNames = toControllerNames(
		options.listControllerName,
		"list",
	);

	const selected = new Set<string>(toStringIterable(options.selected));
	const visible = new Set<string>(toStringIterable(options.visible));
	const listed = new Set<string>(toStringIterable(options.listed));
	const loading = new Set<string>(toStringIterable(options.loading));
	const edited = new Set<string>(toStringIterable(options.edited));
	const combinedMembers = new Map<string, Set<string>>();
	const derivedCacheKeys = new Map<string, string>();

	if (isRecord(state)) {
		const rawSources = state[featureSourcesControllerName];
		const sources: FeatureSourcesState = isRecord(rawSources)
			? (rawSources as FeatureSourcesState)
			: {};

		for (const [sourceId, source] of Object.entries(sources)) {
			if (!isRecord(source)) {
				continue;
			}
			if (source.isLoading === true) {
				loading.add(sourceId);
			}
			if (hasFeatureSourceLocalEdits(source)) {
				edited.add(sourceId);
			}
			if (
				source.type === "combined" &&
				Array.isArray(source.featureSourceNames)
			) {
				const members = new Set<string>();
				for (const memberId of source.featureSourceNames) {
					if (typeof memberId === "string" && memberId.length > 0) {
						members.add(memberId);
					}
				}
				if (members.size > 0) {
					combinedMembers.set(sourceId, members);
				}
			}
			if (typeof source.url === "string" && source.url.length > 0) {
				try {
					derivedCacheKeys.set(
						sourceId,
						buildDocumentCacheKey({
							url: source.url,
							revision: options.featureSourceRevision,
						}),
					);
				} catch {
					// A malformed URL only skips this source's derived cache key;
					// it must not abort protection for every other source.
				}
			}
		}

		for (const mapName of mapControllerNames) {
			const mapSlice = state[mapName];
			if (isRecord(mapSlice)) {
				collectVisibleLayerSourceIds(
					mapSlice,
					featureSourcesControllerName,
					visible,
				);
			}
		}

		for (const selectionName of selectionControllerNames) {
			const selectionSlice = state[selectionName];
			if (isRecord(selectionSlice)) {
				collectSelectedSourceIds(
					sources,
					selectionSlice as FeatureSelectionsState,
					selected,
				);
			}
		}

		for (const listName of listControllerNames) {
			const listSlice = state[listName];
			if (
				isRecord(listSlice) &&
				listSlice.visible === true &&
				typeof listSlice.featureSource === "string" &&
				listSlice.featureSource.length > 0
			) {
				listed.add(listSlice.featureSource);
			}
		}
	}

	mergeRelationMaps(combinedMembers, options.combinedMembers);

	let sourceToCacheKey: StringMapping | undefined;
	if (options.sourceToCacheKey || derivedCacheKeys.size > 0) {
		const mergedKeys = new Map<string, string>(derivedCacheKeys);
		if (options.sourceToCacheKey) {
			const entries: Iterable<[string, string | undefined]> =
				isReadonlyMap(options.sourceToCacheKey)
					? options.sourceToCacheKey.entries()
					: Object.entries(options.sourceToCacheKey);
			for (const [sourceId, cacheKey] of entries) {
				if (sourceId && cacheKey) {
					mergedKeys.set(sourceId, cacheKey);
				}
			}
		}
		sourceToCacheKey = mergedKeys;
	}

	return computeProtectedSources({
		selected,
		deepLink: options.deepLink,
		visible,
		listed,
		tagFilter: options.tagFilter,
		moduleKeep: options.moduleKeep,
		loading,
		edited,
		pinned: options.pinned,
		combinedMembers,
		dependencies: options.dependencies,
		sourceToCacheKey,
	});
}
