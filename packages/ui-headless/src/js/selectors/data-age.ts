import {hasFeatureSourceLoadError} from "@mapsight/core/lib/feature-sources/selectors";
import type {FeatureSourcesState} from "@mapsight/core/lib/feature-sources/types";
import type {MapState} from "@mapsight/core/lib/map/state";
import type {State} from "@mapsight/core/types";

import {FEATURE_SOURCES, MAP} from "../config/constants/controllers";

export type DataAge = {
	/** When the oldest data on the map was loaded, in milliseconds. */
	loadedAt: number;
	/** When the first of the sources reaches its `staleAfter`. */
	staleAt: number;
};

/**
 * Age of the data that the visible layers show, from their feature sources with
 * `staleAfter`. A combined source counts through the sources whose features it
 * contains.
 *
 * `null` if no visible layer uses such a source, or none has been loaded yet.
 */
export function dataAgeSelector(
	state: State,
	mapControllerName: string = MAP,
): DataAge | null {
	const map = state[mapControllerName] as MapState | undefined;
	const checkedSources = new Set<unknown>();
	let age: DataAge | null = null;

	const addSource = (
		sources: FeatureSourcesState | undefined,
		id: string,
	) => {
		const source = sources?.[id];
		if (!source || checkedSources.has(source)) {
			return;
		}
		checkedSources.add(source);
		if (source.type === "combined") {
			for (const name of source.featureSourceNames ?? []) {
				// A combined source leaves out the features of a failed one.
				if (!hasFeatureSourceLoadError(sources?.[name])) {
					addSource(sources, name);
				}
			}
		} else if (source.staleAfter && source.loadedAt) {
			const staleAt = source.loadedAt + source.staleAfter;
			age = {
				loadedAt: Math.min(source.loadedAt, age?.loadedAt ?? Infinity),
				staleAt: Math.min(staleAt, age?.staleAt ?? Infinity),
			};
		}
	};

	for (const layerId of map?.visibleLayers ?? []) {
		const layerSource = map?.layers?.[layerId]?.options?.source;
		if (layerSource?.type !== "VectorFeatureSource") {
			continue;
		}
		const {featureSourceId, featureSourcesControllerName} =
			layerSource.options ?? {};
		if (typeof featureSourceId === "string") {
			addSource(
				state[
					typeof featureSourcesControllerName === "string"
						? featureSourcesControllerName
						: FEATURE_SOURCES
				] as FeatureSourcesState | undefined,
				featureSourceId,
			);
		}
	}

	return age;
}
