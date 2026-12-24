import {memo, useMemo, useState} from "react";
import {useDispatch, useSelector} from "react-redux";

import {
	useDocumentLanguage,
	useTranslate,
} from "@mapsight/ui-headless/runtime/react";

import {TAG_FILTER} from "../../config/constants/controllers";
import useMatchingTagCounts from "../../hooks/useMatchingTagCounts";
import {setTagGroupVisible, setTagVisible} from "../../store/actions";
import {
	type RootStateSlice,
	createTagGroupVisibleSelector,
	tagSwitcherFeatureSourcesControllerNameSelector,
} from "../../store/selectors";
import MapsightIcon from "../mapsight-icon/mapsight-icon";
import SwitcherHeader from "../switcher/SwitcherHeader";
import type {TagSwitcherProps} from "./TagSwitcher";

/** Chips of a collapsed group. A group collapses only if that hides more than two. */
const COLLAPSED_CHIPS = 8;
const COLLAPSE_FROM = COLLAPSED_CHIPS + 3;

type TagCounts = Record<string, number>;

type TagChipsProps = Omit<
	TagSwitcherProps,
	"display" | "featureSourceId" | "sortTags"
> & {featureSourceId: string};

type TagChipGroupProps = Omit<TagChipsProps, "groupedTagData"> & {
	group: string;
	count: number;
	/** All features per tag. Sets the order, which stays the same while choosing. */
	tags: TagCounts;
	/** Features per tag under the current choice. */
	matching?: TagCounts;
};

function TagChipGroup({
	featureSourceId,
	group,
	count,
	tags,
	matching,
	toggleableGroups,
	tagIcons,
	headlineAs,
}: TagChipGroupProps) {
	const dispatch = useDispatch();
	const translate = useTranslate();
	const locale = useDocumentLanguage();
	const [expanded, setExpanded] = useState(false);
	const visibleTags = useSelector(
		(state: RootStateSlice) =>
			state[TAG_FILTER]?.visibleTags?.[featureSourceId]?.[group],
	);
	const groupVisible = useSelector(
		createTagGroupVisibleSelector(featureSourceId, group),
	);
	const sortedTags = useMemo(
		() =>
			Object.keys(tags).sort(
				(a, b) =>
					tags[b]! - tags[a]! ||
					a.localeCompare(b, locale, {numeric: true}),
			),
		[tags, locale],
	);
	const collapsible = sortedTags.length >= COLLAPSE_FROM;
	// Chosen tags stay in sight, so that they can be removed.
	const shownTags = sortedTags.filter(
		(tag, index) =>
			!collapsible ||
			expanded ||
			index < COLLAPSED_CHIPS ||
			visibleTags?.[tag],
	);

	return (
		<div className="ms3-tag-chips__group">
			<SwitcherHeader
				as={headlineAs}
				className="ms3-tag-chips__header"
				label={group}
				count={count}
				active={!toggleableGroups || groupVisible}
				toggleActive={
					toggleableGroups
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
			<ul className="ms3-tag-chips__list" aria-label={group}>
				{shownTags.map((tag) => {
					const visible = visibleTags?.[tag] === true;
					const matchingCount =
						matching && Object.hasOwn(matching, tag)
							? matching[tag]!
							: 0;
					const disabled = matchingCount === 0 && !visible;
					const toggle = () =>
						dispatch(
							setTagVisible(
								featureSourceId,
								group,
								tag,
								!visible,
							),
						);
					return (
						<li key={tag}>
							<button
								type="button"
								className="ms3-tag-chip"
								aria-pressed={visible}
								// Not `disabled`, which would drop the focus.
								aria-disabled={disabled || undefined}
								onClick={disabled ? undefined : toggle}
							>
								<MapsightIcon
									id={tagIcons?.[tag]}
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
		</div>
	);
}

/** Tag filter as chips with the number of features each tag still leads to. */
function TagChips({groupedTagData = {}, ...props}: TagChipsProps) {
	const matching = useMatchingTagCounts(
		props.featureSourceId,
		useSelector(tagSwitcherFeatureSourcesControllerNameSelector),
	);

	return (
		<div className="ms3-tag-switcher ms3-tag-chips">
			{Object.entries(groupedTagData).map(([group, data]) => (
				<TagChipGroup
					{...props}
					{...data}
					key={group}
					group={group}
					matching={matching[group]?.tags}
				/>
			))}
		</div>
	);
}

export default memo(TagChips);
