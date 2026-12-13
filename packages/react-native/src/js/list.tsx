import {type ReactElement, useMemo} from "react";
import {FlatList, type FlatListProps} from "react-native";
import {useSelector} from "react-redux";

import {
	type MapsightUiFeature,
	listUiOptionsSelector,
	preselectSelectionFeatureIdsSelector,
	selectSelectionFeatureIdsSelector,
	useAutoloadFeatureSource,
	useFeatureListFeatureSource,
	useFeatureSourceLoadState,
	usePaginatedFilteredFeatures,
	useSelectFeatureHeadless,
} from "@mapsight/ui-headless";

import {type FeatureRow, type FeatureRowStyles, renderRow} from "./feature-row";

export type {FeatureRow, FeatureRowStyles} from "./feature-row";

export interface MapsightFeatureListProps extends Omit<
	FlatListProps<MapsightUiFeature>,
	"data" | "renderItem" | "ListEmptyComponent"
> {
	listControllerName?: string;
	autoload?: boolean;
	sort?: boolean;
	filter?: boolean;
	/** Replace the default appearance without replacing the accessible row. */
	rowStyles?: FeatureRowStyles | ((row: FeatureRow) => FeatureRowStyles);
	renderItem?: (row: FeatureRow) => ReactElement | null;
	renderEmpty?: (
		state: ReturnType<typeof useFeatureSourceLoadState>,
	) => ReactElement | null;
	onSelect?: (feature: MapsightUiFeature | null) => void;
}

const keyById = (feature: MapsightUiFeature) => String(feature.id);

/** Virtualized list using the same source, filters and selections as the map. */
export function MapsightFeatureList({
	listControllerName,
	autoload = true,
	sort = true,
	filter = true,
	rowStyles,
	renderItem = (row) => renderRow(row, rowStyles),
	renderEmpty,
	onSelect,
	...props
}: MapsightFeatureListProps) {
	const {featureSource, featureSourceId} =
		useFeatureListFeatureSource(listControllerName);
	useAutoloadFeatureSource(autoload, featureSourceId);
	const status = useFeatureSourceLoadState(featureSourceId ?? "");
	const options = useSelector(listUiOptionsSelector);
	const {filteredFeatures} = usePaginatedFilteredFeatures(
		featureSource,
		featureSourceId,
		options,
		sort,
		filter,
	);
	const {selectFeature, clearSelection, selectionName} =
		useSelectFeatureHeadless();
	const ids = useSelector(
		selectionName === "preselect"
			? preselectSelectionFeatureIdsSelector
			: selectSelectionFeatureIdsSelector,
	);
	const selection = useMemo(() => new Set(ids), [ids]);
	// As on the web, the filter applies only while something is selected.
	const data =
		options.showSelectedOnly && selection.size
			? filteredFeatures.filter((item) => selection.has(String(item.id)))
			: filteredFeatures;
	return (
		<FlatList
			keyExtractor={keyById}
			{...props}
			data={data}
			ListEmptyComponent={
				data.length ? undefined : (renderEmpty?.(status) ?? undefined)
			}
			renderItem={({item, index}) => {
				const selected = selection.has(String(item.id));
				const disabled =
					options.selectOnClick === false ||
					item.properties?.selectable === false;
				return renderItem({
					item,
					index,
					selected,
					disabled,
					onPress() {
						if (disabled) return;
						if (selected && options.deselectOnClick) {
							clearSelection();
							onSelect?.(null);
						} else {
							selectFeature(item.id);
							onSelect?.(item);
						}
					},
				});
			}}
		/>
	);
}
