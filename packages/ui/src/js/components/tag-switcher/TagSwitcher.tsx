import type {ElementType} from "react";
import {memo, useMemo} from "react";

import {useDocumentLanguage} from "@mapsight/ui-headless/runtime/react";

import GroupedSwitcher from "../switcher/GroupedSwitcher";
import type {SwitcherHeaderProps} from "../switcher/SwitcherHeader";
import createTagSwitcherEntry from "./createTagSwitcherEntry";
import createTagSwitcherHeader from "./createTagSwitcherHeader";

export type TagSwitcherProps = {
	groupedTagData?: Record<
		string,
		{tags: Record<string, number>; count: number}
	>;
	featureSourceId?: string;
	toggleableGroups?: boolean;
	sortTags?: boolean;
	headlineAs?: ElementType;
};

function TagSwitcher({
	groupedTagData,
	featureSourceId,
	toggleableGroups = false,
	sortTags = true,
	headlineAs,
}: TagSwitcherProps) {
	function renderEntry(id: string, group: string | null) {
		if (!featureSourceId || group === null) {
			return null;
		}
		const E = createTagSwitcherEntry(featureSourceId, group, id);
		return <E key={id} count={groupedTagData?.[group]?.tags[id]} />;
	}

	function renderHeader(
		group: string,
		props: Omit<SwitcherHeaderProps, "label">,
	) {
		if (!featureSourceId) {
			return null;
		}
		const H = createTagSwitcherHeader(featureSourceId, group);
		return (
			<H
				{...props}
				count={groupedTagData?.[group]?.count}
				toggleable={toggleableGroups}
			/>
		);
	}

	const locale = useDocumentLanguage();

	const groupedIds = useMemo(() => {
		// Object.fromEntries needs babel runtime core3
		const groupedIdsTmp: Record<string, string[]> = {};
		if (!groupedTagData) {
			return groupedIdsTmp;
		}
		Object.keys(groupedTagData).forEach((group) => {
			const groupTags = Object.keys(groupedTagData[group]?.tags ?? {});
			if (sortTags) {
				groupTags.sort((a, b) =>
					a.localeCompare(b, locale, {numeric: true}),
				);
			}
			groupedIdsTmp[group] = groupTags;
		});
		return groupedIdsTmp;
	}, [groupedTagData, sortTags, locale]);

	return (
		<GroupedSwitcher
			className="ms3-tag-switcher"
			headlineAs={headlineAs}
			groupedIds={groupedIds}
			renderEntry={renderEntry}
			renderHeader={renderHeader}
		/>
	);
}

export default memo(TagSwitcher);
