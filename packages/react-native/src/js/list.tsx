import {type ReactElement, useMemo} from "react";
import {FlatList, type FlatListProps, Pressable, Text} from "react-native";
import {useSelector} from "react-redux";

import {
	type MapsightUiFeature,
	getFeatureProperty,
	listUiOptionsSelector,
	preselectSelectionFeatureIdsSelector,
	selectSelectionFeatureIdsSelector,
	useAutoloadFeatureSource,
	useFeatureListFeatureSource,
	useFeatureSourceLoadState,
	usePaginatedFilteredFeatures,
	useSelectFeatureHeadless,
} from "@mapsight/ui-headless";

export interface FeatureRow {
	item: MapsightUiFeature;
	index: number;
	selected: boolean;
	disabled: boolean;
	onPress: () => void;
}

export interface MapsightFeatureListProps extends Omit<
	FlatListProps<MapsightUiFeature>,
	"data" | "renderItem" | "ListEmptyComponent"
> {
	listControllerName?: string;
	autoload?: boolean;
	sort?: boolean;
	filter?: boolean;
	renderItem?: (row: FeatureRow) => ReactElement | null;
	renderEmpty?: (
		state: ReturnType<typeof useFeatureSourceLoadState>,
	) => ReactElement | null;
	onSelect?: (feature: MapsightUiFeature | null) => void;
}

function renderRow({item, selected, disabled, onPress}: FeatureRow) {
	const label =
		getFeatureProperty(item, "listName") ??
		getFeatureProperty(item, "name") ??
		item.id;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{selected, disabled}}
			disabled={disabled}
			onPress={onPress}
			style={{padding: 12}}
		>
			<Text style={{fontWeight: selected ? "bold" : "normal"}}>
				{typeof label === "string" || typeof label === "number"
					? label
					: item.id}
			</Text>
		</Pressable>
	);
}

const keyById = (feature: MapsightUiFeature) => String(feature.id);

/** Virtualized list using the same source, filters and selections as the map. */
export function MapsightFeatureList({
	listControllerName,
	autoload = true,
	sort = true,
	filter = true,
	renderItem = renderRow,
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
		{
			itemsPerPage: options.itemsPerPage ?? 10,
			paginationControl: options.paginationControl ?? false,
		},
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
	const data = options.showSelectedOnly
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
