import type {ComponentType, ElementType, PropsWithChildren} from "react";
import {createContext, useContext, useMemo} from "react";

import type {FullUiState, MapsightUiView} from "../../types";
import type {
	FeatureListItemDistanceLabelProps,
	SelectFeatureHandler,
} from "../feature-list-item/types";
import type {FeatureListStateProps} from "./hooks/useFeatureListState";

export type FeatureListItemContextProps = {
	showFeatureListInfo: boolean;
	enableKeyboardControl: boolean;
	selectFeature: SelectFeatureHandler;
	deselectFeature: () => void;
	distanceLabelAs?: ComponentType<FeatureListItemDistanceLabelProps> | null;
	as?: ElementType;
};

export type FeatureListContextValue = {
	state: Omit<FeatureListStateProps, "listUiOptions">;
	listUiOptions: Partial<FullUiState["list"]>;
	/** Shared by built-in rows; older custom providers may omit it. */
	view?: MapsightUiView;
	enableKeyboardControl: boolean;
	showFeatureListInfo: boolean;
	selectFeature: SelectFeatureHandler;
	deselectFeature: () => void;
	itemProps: FeatureListItemContextProps;
};

const FeatureListContext = createContext<FeatureListContextValue | null>(null);
FeatureListContext.displayName = "FeatureListContext";

type RowContext = Pick<FeatureListContextValue, "view" | "listUiOptions">;
const FeatureListRowContext = createContext<RowContext | null>(null);

export function useFeatureListRowContext() {
	const value = useContext(FeatureListRowContext);
	if (!value) throw new Error("FeatureListContext is not provided");
	return value;
}

export const FeatureListContextProvider = ({
	value,
	children,
}: PropsWithChildren<{
	value: FeatureListContextValue;
}>) => {
	const {view, listUiOptions} = value;
	const rowValue = useMemo(
		() => ({view, listUiOptions}),
		[view, listUiOptions],
	);
	return (
		<FeatureListContext.Provider value={value}>
			<FeatureListRowContext.Provider value={rowValue}>
				{children}
			</FeatureListRowContext.Provider>
		</FeatureListContext.Provider>
	);
};

export const useFeatureListContext = () => {
	const value = useContext(FeatureListContext);
	if (value === null) {
		throw new Error("FeatureListContext is not provided");
	}

	return value;
};
