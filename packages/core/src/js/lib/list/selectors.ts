import {createFilteredFeatureSourceSelector} from "@/lib/feature-sources/selectors";
import type {FeatureSourceState} from "@/lib/feature-sources/types";
import type {ListState} from "@/lib/list/types";
import type {Selector, State} from "@/types";

export const featureSourceIdSelector = (state?: ListState) =>
	state?.featureSource;

export function createListFeatureSelector(
	listControllerName: string,
	featureSourcesControllerName: string,
) {
	let selector: Selector<FeatureSourceState | undefined> | undefined;
	let currentFeatureSourceId: string | undefined;

	return function listFeatureSelector(state: State) {
		const listState = state[listControllerName] as ListState | undefined;
		const featureSourceId = featureSourceIdSelector(listState);
		if (featureSourceId !== currentFeatureSourceId) {
			currentFeatureSourceId = featureSourceId;
			// A list without a source has no features.
			selector = featureSourceId
				? createFilteredFeatureSourceSelector(
						featureSourcesControllerName,
						featureSourceId,
						listControllerName,
					)
				: undefined;
		}

		return selector?.(state);
	};
}
