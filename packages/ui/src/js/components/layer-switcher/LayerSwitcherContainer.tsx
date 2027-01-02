import type {ElementType, ReactNode} from "react";
import {memo, useCallback} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import type {ActionPath} from "@mapsight/core/lib/base/actions";
import type {MapState} from "@mapsight/core/lib/map/state";
import {layerIdsIntegratedSwitcherSelector} from "@mapsight/core/lib/map/state-selectors";

import GroupedLayerSwitcher from "./GroupedLayerSwitcher";
import LayerSwitcher from "./LayerSwitcher";
import LayerSwitcherEntry from "./LayerSwitcherEntry";
import SplitBaseLayerSwitcher from "./SplitBaseLayerSwitcher";
import {
	cachedMakeFeatureSourceFromLayerIdSelector,
	cachedMakeFeatureSourceIdFromLayerIdSelector,
	cachedMakeLayerLockedInLayerSwitcherSelector,
	cachedMakeLayerTitleSelector,
	cachedMakeLayerVisibleSelector,
} from "./layer-switcher-selectors";

export type LayerSwitcherContainerProps = {
	as?: ElementType;
	baseClassName?: string;
	onClose?: () => void;
	layerIdsSelector?: (state: MapState) => string[];
	grouped?: boolean;
	/** Explicit group/section element. Otherwise contextual with the flag, h3 without it. */
	headlineAs?: ElementType;
	/** Explicit split-mode overlay group element. Otherwise contextual, or h4 without the flag. */
	groupHeadlineAs?: ElementType;
	splitBaseLayers?: boolean;
	/** Opt-in: overlay groups collapse and show visible/total counts. Only with `splitBaseLayers`. */
	collapsibleGroups?: boolean;
	setFeatureSourceIdPath?: ActionPath | null;
	/** Optional host content after each entry title (base and overlay). */
	renderEntryEnd?: (layerId: string) => ReactNode;
};

function LayerSwitcherContainer({
	as: T = "div",
	baseClassName = "ms3-layer-switcher-container", // TODO: Use generic class name
	onClose,
	layerIdsSelector = layerIdsIntegratedSwitcherSelector,
	grouped = false,
	splitBaseLayers = false,
	collapsibleGroups = false,
	setFeatureSourceIdPath,
	renderEntryEnd,
	headlineAs,
	groupHeadlineAs,
	...attributes
}: LayerSwitcherContainerProps) {
	const translate = useTranslate();
	const createLayerEntry = useCallback(
		(
			id: string,
			entrySetFeatureSourceIdPath?: ActionPath | null,
			exclusive = false,
		) => (
			<LayerSwitcherEntry
				key={id}
				layerId={id}
				titleSelector={cachedMakeLayerTitleSelector(id)}
				lockedSelector={cachedMakeLayerLockedInLayerSwitcherSelector(
					id,
				)}
				layerVisibilitySelector={cachedMakeLayerVisibleSelector(id)}
				featureSourceSelector={cachedMakeFeatureSourceFromLayerIdSelector(
					id,
				)}
				featureSourceIdSelector={cachedMakeFeatureSourceIdFromLayerIdSelector(
					id,
				)}
				setFeatureSourceIdPath={entrySetFeatureSourceIdPath}
				exclusive={exclusive}
				end={renderEntryEnd?.(id)}
			/>
		),
		[renderEntryEnd],
	);
	const renderLayerEntry = useCallback(
		(id: string) => createLayerEntry(id, setFeatureSourceIdPath),
		[createLayerEntry, setFeatureSourceIdPath],
	);
	const renderBaseLayerEntry = useCallback(
		(id: string) => createLayerEntry(id, null, true),
		[createLayerEntry],
	);

	return (
		<T
			className={`${baseClassName} ${baseClassName}--${
				splitBaseLayers
					? "split-base-layers"
					: grouped
						? "grouped"
						: "ungrouped"
			}`}
		>
			{splitBaseLayers ? (
				<SplitBaseLayerSwitcher
					layerIdsSelector={layerIdsSelector}
					renderBaseLayerEntry={renderBaseLayerEntry}
					renderEntry={renderLayerEntry}
					collapsibleGroups={collapsibleGroups}
					headlineAs={headlineAs}
					groupHeadlineAs={groupHeadlineAs}
					{...attributes}
				/>
			) : grouped ? (
				<GroupedLayerSwitcher
					headlineAs={headlineAs}
					layerIdsSelector={layerIdsSelector}
					renderEntry={renderLayerEntry}
					{...attributes}
				/>
			) : (
				<LayerSwitcher
					headlineAs={headlineAs}
					layerIdsSelector={layerIdsSelector}
					renderEntry={renderLayerEntry}
					{...attributes}
				/>
			)}

			{onClose && (
				<button
					className="ms3-layer-switcher__close-button [ ms3-dialog-close-button ]"
					type="button"
					onClick={onClose}
				>
					<span className="ms3-visuallyhidden">
						{translate("ui.map-overlay.layer-switcher.closeLayers")}
					</span>
				</button>
			)}
		</T>
	);
}

export default memo(LayerSwitcherContainer);
