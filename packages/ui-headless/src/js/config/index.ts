import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";
import type {LayerState, Options} from "@mapsight/core/lib/map/state";

import {
	type MapsightSiteConfig,
	defaultTopOffsetForView,
	getSiteConfig,
	setSiteConfig,
} from "../runtime/ssr-context";
import {
	FEATURE_LIST,
	FEATURE_SELECTIONS,
	FEATURE_SOURCES,
	MAP,
	PROJECTIONS,
	TIME_FILTER,
} from "./constants/controllers";
import featureSelections, {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_SELECT,
} from "./feature/selections";

export * from "./map/navigation";
export {
	defaultTopOffsetForView,
	getSiteConfig,
	setSiteConfig,
	type MapsightSiteConfig,
};

/** Structural stand-ins for the OpenLayers types (`ol/coordinate`, `ol/extent`, `ol/proj`). */
export type Coordinate = number[];
export type Extent = number[];
export type ProjectionLike = string | object;

export const defaultProjections: Array<ProjectionLike> = [];

export function mapViewCenter(x: number, y: number): Coordinate {
	return [x, y];
}

export function mapViewExtent(
	minx: number,
	miny: number,
	maxx: number,
	maxy: number,
): Extent {
	return [minx, miny, maxx, maxy];
}

export function mapView(
	center: Coordinate,
	extent: Extent,
	zoom = 13,
	minZoom = 5,
	maxZoom = 18,
): Options {
	return {
		center: center,
		extent: extent,
		zoom: zoom,
		minZoom: minZoom,
		maxZoom: maxZoom,
	};
}

// FIXME need function for layers

/**
 * Map slice of a Mapsight config: layers, view and projections. Renderer
 * settings such as pointer interactions are left out; `@mapsight/ui`'s `map()`
 * adds the OpenLayers ones.
 *
 * `projections` takes `[code, definition]` entries with a proj4 string, for
 * example `["EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs"]`.
 */
export function map(
	layers: Record<string, LayerState>,
	view: Options,
	projections = defaultProjections,
	visible = false,
) {
	if (!projections) {
		projections = defaultProjections;
	}

	return {
		[MAP]: {
			layers: layers,
			view: view,
			visible: visible,
		},
		[PROJECTIONS]: projections,
	};
}

export function features(
	featureSources: Record<string, Partial<FeatureSourceState>>,
) {
	return {
		[FEATURE_SELECTIONS]: featureSelections,
		[FEATURE_SOURCES]: featureSources,
	};
}

// TODO derzeit ist nur eine Liste erlaubt!
export function featureList(featureSourceName: string, visible = false) {
	return {
		[FEATURE_LIST]: {
			visible: visible,
			featureSource: featureSourceName,
			featureSelectionHighlight: FEATURE_SELECTION_HIGHLIGHT,
			featureSelectionSelect: FEATURE_SELECTION_SELECT,
		},
	};
}

export function timeFilter(visible = false) {
	return {
		[TIME_FILTER]: {
			// TODO dies gehört nicht in diese js/config und nicht in die
			//  Eigenschaften des TimeFilter-FilterController, sondern in den uiState
			visible: visible,
		},
	};
}

/**
 * Active site configuration proxy.
 *
 * Inside a `MapsightRuntimeScope` (via `runWithMapsightRuntime` or
 * `setMapsightRuntimeScopeResolver`), reads and writes transparently target the
 * active scope's isolated `siteConfig`. Outside any scope, reads and writes
 * target the module-level default `siteConfig` for backwards compatibility.
 */
export const siteConfig: MapsightSiteConfig = new Proxy(
	{} as MapsightSiteConfig,
	{
		get(_target, prop) {
			return Reflect.get(getSiteConfig(), prop) as unknown;
		},
		set(_target, prop, value) {
			return Reflect.set(getSiteConfig(), prop, value);
		},
		defineProperty(_target, prop, descriptor) {
			// Proxy invariants forbid returning true for defining a
			// non-configurable property that does not exist as non-configurable
			// on the target; reject cleanly before mutating the active store.
			if (descriptor.configurable === false) {
				return false;
			}
			return Reflect.defineProperty(getSiteConfig(), prop, descriptor);
		},
		has(_target, prop) {
			return Reflect.has(getSiteConfig(), prop);
		},
		ownKeys() {
			return Reflect.ownKeys(getSiteConfig());
		},
		getOwnPropertyDescriptor(_target, prop) {
			const descriptor = Reflect.getOwnPropertyDescriptor(
				getSiteConfig(),
				prop,
			);
			return descriptor ? {...descriptor, configurable: true} : undefined;
		},
		deleteProperty(_target, prop) {
			return Reflect.deleteProperty(getSiteConfig(), prop);
		},
		isExtensible() {
			return true;
		},
		preventExtensions() {
			return false;
		},
	},
);
