import type {ElementType} from "react";
import {memo, useMemo} from "react";

import {useDocumentLanguage} from "@mapsight/ui-headless/runtime/react";

import GroupedSwitcher from "../switcher/GroupedSwitcher";
import type {SwitcherHeaderProps} from "../switcher/SwitcherHeader";
import TagChips from "./TagChips";
import createTagSwitcherEntry from "./createTagSwitcherEntry";
import createTagSwitcherHeader from "./createTagSwitcherHeader";

export type TagSwitcherProps = {
	groupedTagData?: Record<
		string,
		{tags: Record<string, number>; count: number}
	>;
	featureSourceId?: string;
	toggleableGroups?: boolean;
	/** Sort tags by name. Chips are always sorted by count. */
	sortTags?: boolean;
	/**
	 * `"list"` (default) shows one row per tag, `"chips"` shows chips with the
	 * number of features each tag still leads to.
	 */
	display?: "list" | "chips";
	/** Icon id per tag, shown on its chip. */
	tagIcons?: Record<string, string | undefined>;
	headlineAs?: ElementType;
};

function TagList({
	groupedTagData,
	featureSourceId,
	toggleableGroups = false,
	sortTags = true,
	headlineAs,
}: Omit<TagSwitcherProps, "display" | "tagIcons">) {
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

function TagSwitcher({
	display = "list",
	sortTags,
	tagIcons,
	...props
}: TagSwitcherProps) {
	if (display === "chips") {
		return props.featureSourceId ? (
			<TagChips
				{...props}
				featureSourceId={props.featureSourceId}
				tagIcons={tagIcons}
			/>
		) : null;
	}
	return <TagList {...props} sortTags={sortTags} />;
}

export default memo(TagSwitcher);
