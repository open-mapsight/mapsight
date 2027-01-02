import {useRef} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";

import {TIME_FILTER} from "../../config/constants/controllers";
import type {TimeFilterState} from "../../filters/time-filter";
import {announceStatus} from "../../helpers/announce-status";
import {filterListQuery, hideTagAndTagGroup} from "../../store/actions";
import {type RootStateSlice, listQuerySelector} from "../../store/selectors";
import Button from "../button";
import {hasActiveTagFilter} from "./list-options-popover/useListOptionsController";

function hasActiveTimeFilter(state: {[TIME_FILTER]?: TimeFilterState}) {
	const {fromDate, toDate} = state[TIME_FILTER]?.options ?? {};
	return Boolean(fromDate || toDate);
}

/**
 * Says that a filter is active and resets it, wherever its controls are. A link
 * can set filters before the visitor has seen any of them.
 */
export default function FeatureListActiveFilter() {
	const translate = useTranslate();
	const dispatch = useDispatch();
	const ref = useRef<HTMLDivElement>(null);
	const hasQuery = useSelector((state: RootStateSlice) =>
		Boolean(listQuerySelector(state)?.trim()),
	);
	const hasTags = useSelector(hasActiveTagFilter);
	const hasDates = useSelector(hasActiveTimeFilter);

	const reset = () => {
		// The button disappears. Keep the focus in front of the list.
		ref.current?.focus();
		// Always, so that the search field also drops what it has not sent yet.
		dispatch(filterListQuery("") as never);
		if (hasTags) {
			dispatch(hideTagAndTagGroup());
		}
		if (hasDates) {
			dispatch(
				mergeFilterOptions(TIME_FILTER, {fromDate: null, toDate: null}),
			);
		}
		announceStatus(translate("ui.feature-list.filter.reset-status"));
	};

	return (
		<div
			ref={ref}
			className="ms3-list-active-filter"
			role="group"
			aria-label={translate("ui.feature-list.options.filter")}
			tabIndex={-1}
		>
			{hasQuery || hasTags || hasDates ? (
				<>
					<span>
						{translate("ui.feature-list.options.filterActive")}
					</span>
					<Button onClick={reset}>
						{translate("ui.feature-list.filter.reset")}
					</Button>
				</>
			) : null}
		</div>
	);
}
