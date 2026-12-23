import type {ElementType} from "react";
import {memo, useMemo, useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import {
	useDocumentLanguage,
	useTranslate,
} from "@mapsight/ui-headless/runtime/react";

import {TAG_FILTER} from "../../config/constants/controllers";
import {HeadingContent, useHeadingElement} from "../../headings";
import useMatchingTagCounts from "../../hooks/useMatchingTagCounts";
import {setTagGroupVisible, setTagVisible} from "../../store/actions";
import {
	type RootStateSlice,
	tagSwitcherFeatureSourcesControllerNameSelector,
} from "../../store/selectors";
import MapsightIcon from "../mapsight-icon/mapsight-icon";
import SwitcherHeader from "../switcher/SwitcherHeader";
import type {TagSwitcherProps} from "./TagSwitcher";

/** Chips of a collapsed group. A group collapses only if that hides more than two. */
const COLLAPSED_CHIPS = 8;
const COLLAPSE_FROM = COLLAPSED_CHIPS + 3;

const NONE: Record<string, never> = {};

type TagChipGroupProps = {
	featureSourceId: string;
	group: string;
	/** All features per tag. Sets the order, which stays the same while choosing. */
	tags: Record<string, number>;
	count: number;
	/** Features per tag under the current choice. */
	matching: Record<string, number>;
	toggleable: boolean;
	tagIcons: Record<string, string | undefined>;
	headlineAs?: ElementType;
};

function TagChipGroup({
	featureSourceId,
	group,
	tags,
	count,
	matching,
	toggleable,
	tagIcons,
	headlineAs,
}: TagChipGroupProps) {
	const dispatch = useDispatch();
	const translate = useTranslate();
	const locale = useDocumentLanguage();
	const Headline = useHeadingElement("switcher", "h3", headlineAs);
	const [expanded, setExpanded] = useState(false);
	const visibleTags = useSelector(
		(state: RootStateSlice) =>
			state[TAG_FILTER]?.visibleTags?.[featureSourceId]?.[group],
	);
	const groupVisible = useSelector(
		(state: RootStateSlice) =>
			state[TAG_FILTER]?.visibleTagGroups?.[featureSourceId]?.[group] ===
			true,
	);

	const sortedTags = useMemo(
		() =>
			Object.keys(tags).sort(
				(a, b) =>
					(tags[b] ?? 0) - (tags[a] ?? 0) ||
					a.localeCompare(b, locale, {numeric: true}),
			),
		[tags, locale],
	);
	const collapsible = sortedTags.length >= COLLAPSE_FROM;
	// Chosen tags stay in sight, so that they can be removed.
	const shownTags =
		collapsible && !expanded
			? sortedTags.filter(
					(tag, index) =>
						index < COLLAPSED_CHIPS || visibleTags?.[tag],
				)
			: sortedTags;

	return (
		<div className="ms3-tag-chips__group">
			<SwitcherHeader
				as={Headline}
				className="ms3-tag-chips__header"
				label={group}
				count={count}
				active={!toggleable || groupVisible}
				toggleActive={
					toggleable
						? () =>
								dispatch(
									setTagGroupVisible(
										featureSourceId,
										group,
										!groupVisible,
									),
								)
						: undefined
				}
			/>
			<HeadingContent headingAs={Headline}>
				<ul className="ms3-tag-chips__list" aria-label={group}>
					{shownTags.map((tag) => {
						const visible = visibleTags?.[tag] === true;
						const matchingCount = matching[tag] ?? 0;
						const disabled = matchingCount === 0 && !visible;
						return (
							<li key={tag}>
								<button
									type="button"
									className="ms3-tag-chip"
									aria-pressed={visible}
									// Not `disabled`, which would drop the focus.
									aria-disabled={disabled || undefined}
									onClick={() => {
										if (!disabled) {
											dispatch(
												setTagVisible(
													featureSourceId,
													group,
													tag,
													!visible,
												),
											);
										}
									}}
								>
									<MapsightIcon
										id={tagIcons[tag]}
										className="ms3-tag-chip__icon"
										height={20}
										inheritColor
									/>
									<span>
										{tag}{" "}
										<span className="ms3-tag-chip__count">
											{matchingCount}
										</span>
									</span>
								</button>
							</li>
						);
					})}
					{collapsible ? (
						<li>
							<button
								type="button"
								className="ms3-tag-chip ms3-tag-chip--more"
								aria-expanded={expanded}
								onClick={() => setExpanded(!expanded)}
							>
								{expanded
									? translate("ui.tag-switcher.less")
									: `${translate("ui.tag-switcher.more")} (${sortedTags.length - shownTags.length})`}
							</button>
						</li>
					) : null}
				</ul>
			</HeadingContent>
		</div>
	);
}

/** Tag filter as chips with the number of features each tag still leads to. */
function TagChips({
	groupedTagData = NONE,
	featureSourceId,
	toggleableGroups = false,
	tagIcons = NONE,
	headlineAs,
}: Omit<TagSwitcherProps, "display" | "sortTags">) {
	const controllerName = useSelector(
		tagSwitcherFeatureSourcesControllerNameSelector,
	);
	const matching = useMatchingTagCounts(featureSourceId, controllerName);

	return (
		<div className="ms3-tag-switcher ms3-tag-chips">
			{featureSourceId
				? Object.entries(groupedTagData).map(
						([group, {tags, count}]) => (
							<TagChipGroup
								key={group}
								featureSourceId={featureSourceId}
								group={group}
								tags={tags}
								count={count}
								matching={matching[group] ?? NONE}
								toggleable={toggleableGroups}
								tagIcons={tagIcons}
								headlineAs={headlineAs}
							/>
						),
					)
				: null}
		</div>
	);
}

export default memo(TagChips);
