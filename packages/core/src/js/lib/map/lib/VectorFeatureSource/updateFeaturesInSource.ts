import type OlFeature from "ol/Feature";
import type VectorSource from "ol/source/Vector";

import {DEFAULT_CORE_PROPERTY_KEYS} from "@mapsight/lib-ol/feature/defaultCorePropertyKeys";
import geometriesEqual from "@mapsight/lib-ol/geometry/geometriesEqual";

import {getOlFeatureId} from "@/lib/helpers/ol";

/**
 * `ol/source/Vector#addFeatureInternal` is declared `protected` in OpenLayers'
 * typings; calling it via a structural type adds features without firing a
 * `change` event per feature (the caller calls `source.changed()` once below).
 */
type VectorSourceWithInternalAdd = VectorSource & {
	addFeatureInternal(feature: OlFeature): void;
};

/**
 * Updates an OpenLayers feature with the given properties.
 * Will trigger OpenLayers observe events when appropriate. Geometry changes
 * dispatch `change:geometry` (and `change`). Other applied keys are set
 * silently, then a single `change` is dispatched if anything changed.
 *
 * Geometry is compared by value (type, layout, flat coordinates). Other keys
 * are applied only when they are in the core / style / identity set; UI-only
 * keys stay on the existing feature. Does NOT remove old properties not
 * defined in new props.
 *
 * TODO: Move to @mapsight/lib-ol?
 *
 * @param baseFeature base feature to modify
 * @param newProps properties to set
 * @param coreKeys style / identity keys to apply (plus geometry)
 * @returns true if changed, false otherwise
 */
function modifyFeature(
	baseFeature: OlFeature,
	newProps: Record<string, unknown>,
	coreKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS,
) {
	const oldProps = baseFeature.getProperties();

	// TODO: Should we remove old properties not existing in new properties?
	let silentChanged = false;
	let nextGeometry: unknown;
	let geometryChanged = false;
	for (const key of Object.keys(newProps)) {
		if (key !== "geometry" && !coreKeys.has(key)) {
			continue;
		}

		const newValue = newProps[key];
		if (oldProps[key] === newValue) {
			continue;
		}

		if (key === "geometry" && geometriesEqual(oldProps[key], newValue)) {
			continue;
		}

		if (key === "geometry") {
			nextGeometry = newValue;
			geometryChanged = true;
			continue;
		}

		silentChanged = true;
		baseFeature.set(key, newValue, true);
	}

	if (geometryChanged) {
		baseFeature.set("geometry", nextGeometry);
		return true;
	}
	if (silentChanged) {
		baseFeature.changed();
		return true;
	}
	return false;
}

/**
 * Update the source with the given features, removing old or unidentifiable features, updating existing features if id matches
 * and adding new features. Will trigger openlayers observe events when appropriate.
 *
 * TODO: Move to @mapsight/lib-ol?
 *
 * @param source source to update
 * @param nextFeatures next features
 * @param coreKeys style / identity keys to apply on matching features
 * @returns flags that indicate the what changes have occurred
 */
export function updateFeaturesInSource(
	source: VectorSource,
	nextFeatures: Array<OlFeature>,
	coreKeys: ReadonlySet<string> = DEFAULT_CORE_PROPERTY_KEYS,
) {
	const features = source.getFeatures();

	let hasChanged = false;
	let hasAdded = false;
	let hasRemoved = false;
	const ids = new Set<string>();
	features.forEach(function handlePreviousFeature(feature) {
		if (!feature) {
			return;
		}

		const id = getOlFeatureId(feature);
		if (id !== undefined) {
			ids.add(id);
		} else {
			// remove features without id
			source.removeFeature(feature);
			hasChanged = true;
			hasRemoved = true;
		}
	});

	nextFeatures.forEach(function updateFeatureInSource(nextFeature) {
		const newId = getOlFeatureId(nextFeature);
		if (newId !== undefined && ids.has(newId)) {
			ids.delete(newId);

			const prevFeature = source.getFeatureById(newId);
			if (prevFeature) {
				const hasFeatureChanged = modifyFeature(
					prevFeature,
					nextFeature.getProperties(),
					coreKeys,
				);
				if (hasFeatureChanged) {
					hasChanged = true;
				}
				return;
			}
		}

		hasChanged = true;
		hasAdded = true;

		(source as VectorSourceWithInternalAdd).addFeatureInternal(nextFeature);
	});

	if (ids.size) {
		hasChanged = true;
		hasRemoved = true;

		for (const id of ids) {
			const oldFeature = source.getFeatureById(id);
			if (oldFeature) source.removeFeature(oldFeature);
		}
	}

	if (hasChanged) {
		source.changed();
	}

	return {changed: hasChanged, added: hasAdded, removed: hasRemoved};
}
