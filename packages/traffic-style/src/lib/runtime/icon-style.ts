import type {IconVariant} from "../icon/icon-id.ts";
import type {IconBitmap, IconCache} from "./cache.ts";
import {defaultIconCache} from "./cache.ts";
import {mapsightIconCacheKey} from "./icon-key.ts";

/** 1×1 transparent PNG used until rasterization completes. */
export const RUNTIME_ICON_PLACEHOLDER_SRC =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=";

type RuntimeIconFeature = {
	changed: () => void;
};

type StyleFeatureScopeHooks = {
	enter: (feature: RuntimeIconFeature) => void;
	exit: () => void;
};

let runtimeIconResolveCount = 0;
const runtimeIconListeners = new Set<() => void>();
const pendingFeaturesByCache = new WeakMap<
	IconCache,
	Map<string, Set<RuntimeIconFeature>>
>();
const inFlightKeysByCache = new WeakMap<IconCache, Set<string>>();
let activeStyleFeature: RuntimeIconFeature | null = null;
const mapRenderCallbacks = new Set<() => void>();
let pendingMapRender = false;

export function getRuntimeIconGeneration() {
	return runtimeIconResolveCount;
}

export function onRuntimeIconChange(listener: () => void): () => void {
	runtimeIconListeners.add(listener);
	return () => {
		runtimeIconListeners.delete(listener);
	};
}

/** Register a map render callback for one map instance. */
export function addRuntimeIconMapRenderCallback(
	callback: () => void,
): () => void {
	mapRenderCallbacks.add(callback);
	return () => {
		mapRenderCallbacks.delete(callback);
	};
}

/** Replace all map render callbacks with a single callback. */
export function setRuntimeIconMapRenderCallback(callback: (() => void) | null) {
	mapRenderCallbacks.clear();
	if (callback) {
		mapRenderCallbacks.add(callback);
	}
}

export function bindRuntimeIconStyleFeatureScope(
	setHooks: (hooks: StyleFeatureScopeHooks | null) => void,
) {
	setHooks({
		enter(feature) {
			activeStyleFeature = feature;
		},
		exit() {
			activeStyleFeature = null;
		},
	});
}

function scheduleMapRender() {
	if (mapRenderCallbacks.size === 0 || pendingMapRender) {
		return;
	}

	pendingMapRender = true;
	queueMicrotask(() => {
		pendingMapRender = false;
		const schedule =
			typeof globalThis.requestAnimationFrame === "function"
				? globalThis.requestAnimationFrame.bind(globalThis)
				: (callback: () => void) => queueMicrotask(callback);
		schedule(() => {
			for (const callback of mapRenderCallbacks) {
				callback();
			}
		});
	});
}

function getPendingFeaturesMap(cache: IconCache) {
	let pendingByCacheKey = pendingFeaturesByCache.get(cache);
	if (!pendingByCacheKey) {
		pendingByCacheKey = new Map();
		pendingFeaturesByCache.set(cache, pendingByCacheKey);
	}
	return pendingByCacheKey;
}

function getInFlightKeys(cache: IconCache) {
	let inFlightKeys = inFlightKeysByCache.get(cache);
	if (!inFlightKeys) {
		inFlightKeys = new Set();
		inFlightKeysByCache.set(cache, inFlightKeys);
	}
	return inFlightKeys;
}

function registerPendingFeature(
	cache: IconCache,
	cacheKey: string,
	feature: RuntimeIconFeature,
) {
	const pendingByCacheKey = getPendingFeaturesMap(cache);
	let features = pendingByCacheKey.get(cacheKey);
	if (!features) {
		features = new Set();
		pendingByCacheKey.set(cacheKey, features);
	}

	features.add(feature);
}

function clearPendingFeatures(cache: IconCache, cacheKey: string) {
	const pendingByCacheKey = pendingFeaturesByCache.get(cache);
	if (!pendingByCacheKey) {
		return;
	}
	pendingByCacheKey.delete(cacheKey);
	if (pendingByCacheKey.size === 0) {
		pendingFeaturesByCache.delete(cache);
	}
}

function clearInFlightKey(cache: IconCache, cacheKey: string) {
	const inFlightKeys = inFlightKeysByCache.get(cache);
	if (!inFlightKeys) {
		return;
	}
	inFlightKeys.delete(cacheKey);
	if (inFlightKeys.size === 0) {
		inFlightKeysByCache.delete(cache);
	}
}

function notifyIconResolved(cache: IconCache, cacheKey: string) {
	const pendingByCacheKey = pendingFeaturesByCache.get(cache);
	const features = pendingByCacheKey?.get(cacheKey);
	clearPendingFeatures(cache, cacheKey);

	if (features) {
		for (const feature of features) {
			feature.changed();
		}
	}

	runtimeIconResolveCount += 1;
	for (const listener of runtimeIconListeners) {
		listener();
	}
	scheduleMapRender();
}

/**
 * Style-function entry point: returns a placeholder immediately and triggers a
 * map re-render once rasterization finishes.
 */
export function mapsightRuntimeIcon(
	mapsightIconId: unknown,
	variant?: IconVariant,
	cache: IconCache = defaultIconCache,
) {
	if (typeof mapsightIconId !== "string" || !mapsightIconId.trim()) {
		return RUNTIME_ICON_PLACEHOLDER_SRC;
	}

	const trimmed = mapsightIconId.trim();
	const cacheKey = mapsightIconCacheKey(trimmed, variant);

	const cached = cache.getCached(trimmed, variant);
	if (cached) {
		return cached.dataUrl;
	}

	const feature = activeStyleFeature;
	if (feature) {
		registerPendingFeature(cache, cacheKey, feature);
	}

	const inFlightKeys = getInFlightKeys(cache);
	if (inFlightKeys.has(cacheKey)) {
		return RUNTIME_ICON_PLACEHOLDER_SRC;
	}

	inFlightKeys.add(cacheKey);

	let request: Promise<IconBitmap | null>;
	try {
		request = cache.get(trimmed, variant);
	} catch {
		clearInFlightKey(cache, cacheKey);
		clearPendingFeatures(cache, cacheKey);
		return RUNTIME_ICON_PLACEHOLDER_SRC;
	}

	void Promise.resolve(request)
		.then((bitmap) => {
			clearInFlightKey(cache, cacheKey);
			if (bitmap?.dataUrl) {
				notifyIconResolved(cache, cacheKey);
			} else {
				clearPendingFeatures(cache, cacheKey);
			}
		})
		.catch(() => {
			clearInFlightKey(cache, cacheKey);
			clearPendingFeatures(cache, cacheKey);
		});

	return RUNTIME_ICON_PLACEHOLDER_SRC;
}

export {mapsightRuntimeIconSize} from "./icon-size.ts";
