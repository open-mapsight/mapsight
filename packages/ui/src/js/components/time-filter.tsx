import type {ChangeEvent, ElementType, FormEvent} from "react";
import {
	memo,
	useContext,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";

import {TIME_FILTER} from "../config/constants/controllers";
import {Heading, useHeadingElement} from "../headings";
import {MatomoEnabledContext} from "../helpers/matomo-context";
// TODO: Replace with generic tracking solution that does not rely on simplejs to be used globally
import {trackEvent} from "../helpers/piwik";

type TimeFilterDateOptions = {
	fromDate?: string | null;
	toDate?: string | null;
};

type TimeFilterRootState = {
	[TIME_FILTER]?: TimeFilterDateOptions & {
		options?: TimeFilterDateOptions;
	};
};

const NAME_FROM = "ms3-timefilter__from";
const NAME_TO = "ms3-timefilter__to";

/**
 * Value of a date input (`yyyy-mm-dd`) for a date from the state. It is the UTC
 * date on the server and in every browser, whatever their time zones are.
 */
const toInputValue = (date: string | null | undefined) => {
	const value = new Date(date || NaN);
	return isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
};

/**
 * A date the user can edit, and the props of its input. It follows changes that
 * come from elsewhere.
 *
 * The browser keeps the text of the input, not React. A visitor can enter a date
 * in the HTML of the server before React has started, and the browser restores
 * dates when they come back to the page. React does not report either.
 */
function useDateDraft(date: string | null | undefined) {
	const value = toInputValue(date);
	const previousValue = useRef(value);
	const ref = useRef<HTMLInputElement>(null);
	const [draft, setDraft] = useState(value);

	useLayoutEffect(() => {
		const input = ref.current!;
		if (value !== previousValue.current) {
			previousValue.current = value;
			input.value = value;
		}
		setDraft(input.value);
	}, [value]);

	const inputProps = {
		ref,
		// An empty string would clear a date that is only half typed.
		defaultValue: value || undefined,
		onChange: (e: ChangeEvent<HTMLInputElement>) =>
			setDraft(e.target.value),
	};
	return [draft, setDraft, inputProps] as const;
}

function fromDateSelector(state: TimeFilterRootState) {
	const slice = state[TIME_FILTER];
	if (!slice) return undefined;
	return slice.options && "fromDate" in slice.options
		? slice.options.fromDate
		: slice.fromDate;
}

function toDateSelector(state: TimeFilterRootState) {
	const slice = state[TIME_FILTER];
	if (!slice) return undefined;
	return slice.options && "toDate" in slice.options
		? slice.options.toDate
		: slice.toDate;
}

function TimeFilter({headlineAs}: {headlineAs?: ElementType} = {}) {
	const translate = useTranslate();
	const Headline = useHeadingElement("timeFilter", headlineAs);

	const baseId = useId();
	const fromId = `${baseId}-from`;
	const toId = `${baseId}-to`;

	const dispatch = useDispatch();
	const isMatomoEnabled = useContext(MatomoEnabledContext);

	const [from, setFrom, fromProps] = useDateDraft(
		useSelector(fromDateSelector),
	);
	const [to, setTo, toProps] = useDateDraft(useSelector(toDateSelector));

	// The browser does not submit incomplete dates or a range that ends before
	// it starts. It tells the user why instead.
	const onSubmit = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();

		dispatch(
			mergeFilterOptions(TIME_FILTER, {
				fromDate: from ? `${from}T00:00:00.000Z` : null,
				// the last day counts as a whole
				toDate: to ? `${to}T23:59:59.999Z` : null,
			}),
		);

		if (isMatomoEnabled) {
			trackEvent("Mapsight", "Filtered");
		}
	};

	// The browser itself then clears dates that are only half typed.
	const onReset = () => {
		setFrom("");
		setTo("");
		dispatch(
			mergeFilterOptions(TIME_FILTER, {fromDate: null, toDate: null}),
		);

		if (isMatomoEnabled) {
			trackEvent("Mapsight", "FilterCleared");
		}
	};

	return (
		<form onSubmit={onSubmit} onReset={onReset} className="ms3-timefilter">
			<Heading as={Headline}>{translate("ui.time-filter.span")}</Heading>
			<p>
				<label htmlFor={fromId}>
					<span className="ms3-visuallyhidden">
						{translate("from")}
					</span>
					<input
						{...fromProps}
						type="date"
						id={fromId}
						name={NAME_FROM}
						max={to || undefined}
					/>
				</label>

				<span aria-hidden="true">-</span>

				<label htmlFor={toId}>
					<span className="ms3-visuallyhidden">
						{translate("to")}
					</span>
					<input
						{...toProps}
						type="date"
						id={toId}
						name={NAME_TO}
						min={from || undefined}
					/>
				</label>

				<button
					type="reset"
					className="ms3-filter-button ms3-filter-button--secondary"
				>
					{translate("reset")}
				</button>

				<button type="submit" className="ms3-filter-button">
					{translate("show")}
				</button>
			</p>
		</form>
	);
}

export default memo(TimeFilter);
