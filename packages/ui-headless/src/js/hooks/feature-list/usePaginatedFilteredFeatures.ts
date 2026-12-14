import {useMemo} from "react";
import {useSelector} from "react-redux";

import type {FeatureSourceState} from "@mapsight/core/lib/feature-sources/types";

import {getFeatureListPage} from "../../selectors/feature-list";
import {
	type RootStateSlice,
	listFilterOptionsSelector,
	listPageSelector,
} from "../../store/selectors";
import type {FullUiState} from "../../types";

export {
	filterFeatures,
	type PaginatedFilteredFeaturesState,
} from "../../selectors/feature-list";

export default function usePaginatedFilteredFeatures(
	featureSource: FeatureSourceState | undefined,
	featureSourceId: string | undefined,
	listUiOptions: Partial<
		Pick<FullUiState["list"], "itemsPerPage" | "paginationControl">
	>,
	sort = true,
	filter = true,
) {
	const {itemsPerPage, paginationControl} = listUiOptions;
	const page = useSelector(listPageSelector);
	const filters = useSelector((state: RootStateSlice) =>
		listFilterOptionsSelector(state, featureSourceId),
	);
	return useMemo(
		() =>
			getFeatureListPage(featureSource, page, filters, {
				sort,
				filter,
				itemsPerPage,
				paginationControl,
			}),
		[
			featureSource,
			page,
			filters,
			sort,
			filter,
			itemsPerPage,
			paginationControl,
		],
	);
}
