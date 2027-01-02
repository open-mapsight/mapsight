import type {ElementType, FormEvent, MouseEvent} from "react";
import {memo, useCallback, useContext, useEffect, useId, useRef} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";
import type {Instance} from "flatpickr/dist/types/instance";

import {mergeFilterOptions} from "@mapsight/core/lib/filter/actions";

import {TIME_FILTER} from "../config/constants/controllers";
import {useFutureFlag} from "../future/context";
import {Heading, useHeadingElement} from "../headings";
import {createLazyModule} from "../helpers/lazy-module";
import {MatomoEnabledContext} from "../helpers/matomo-context";
// TODO: Replace with generic tracking solution that does not rely on simplejs to be used globally
import {trackEvent} from "../helpers/piwik";
import useLazyModule from "../hooks/useLazyModule";
import NativeTimeFilter from "./native-time-filter";
import type {DatePickers} from "./time-filter-date-pickers";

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

const datePickersModule = createLazyModule(
	"calendars of the time filter",
	() => import("./time-filter-date-pickers"),
);

const parseDate = (str: string) => {
	const parts = str
		.replace(/\s+/g, "")
		.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
	if (!parts) {
		return null;
	}

	const day = Number(parts[1]);
	const month = Number(parts[2]);
	const year = Number(parts[3]);
	const date = new Date(Date.UTC(year, month - 1, day));

	if (
		isNaN(date.getTime()) ||
		date.getUTCFullYear() !== year ||
		date.getUTCMonth() !== month - 1 ||
		date.getUTCDate() !== day
	) {
		return null;
	}

	return date;
};

// FIXME i18n
const formatDate = (date: string | null | undefined) => {
	if (!date) {
		return "";
	}

	// State crosses the JSON boundary as ISO strings. Use the same UTC date
	// on the server and client, irrespective of the host process timezone.
	const value = new Date(date);
	if (isNaN(value.getTime())) return "";
	const day = String(value.getUTCDate()).padStart(2, "0");
	const month = String(value.getUTCMonth() + 1).padStart(2, "0");
	const year = value.getUTCFullYear();

	return `${day}.${month}.${year}`;
};

const toLocalCalendarDate = (date: string | null | undefined) => {
	if (!date) {
		return null;
	}

	const value = new Date(date);
	if (isNaN(value.getTime())) {
		return null;
	}

	// Flatpickr renders and compares Date objects in local time; map the UTC
	// calendar date onto local midnight so UTC+ and UTC- timezones show the
	// exact same calendar day.
	return new Date(
		value.getUTCFullYear(),
		value.getUTCMonth(),
		value.getUTCDate(),
	);
};

/** Whether a visitor is still busy with the date in a text field. */
const isBeingTyped = (input: HTMLInputElement) =>
	(input === document.activeElement && input.value !== input.defaultValue) ||
	(input.value.trim() !== "" && !parseDate(input.value));

function setPickerDates(
	{from, to}: DatePickers,
	localFrom: Date | null,
	localTo: Date | null,
) {
	// Update constraints before setting dates so shifting the range outside
	// previous minDate/maxDate bounds is never rejected by flatpickr.
	to.set("minDate", localFrom ?? undefined);
	from.set("maxDate", localTo ?? undefined);

	if (localFrom) {
		from.setDate(localFrom, false);
	} else {
		from.clear(false);
	}

	if (localTo) {
		to.setDate(localTo, false);
	} else {
		to.clear(false);
	}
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

type Props = {headlineAs?: ElementType};

function TimeFilter(props: Props = {}) {
	return useFutureFlag("v8_nativeTimeFilter") ? (
		<NativeTimeFilter {...props} />
	) : (
		<LegacyTimeFilter {...props} />
	);
}

function LegacyTimeFilter({headlineAs}: Props) {
	const translate = useTranslate();
	const Headline = useHeadingElement("timeFilter", "h2", headlineAs);
	// TODO: use react input fields

	const baseId = useId();
	const fromId = `${baseId}-from`;
	const toId = `${baseId}-to`;

	const dispatch = useDispatch();

	const fromDate = useSelector(fromDateSelector);
	const toDate = useSelector(toDateSelector);

	const fromInputRef = useRef<HTMLInputElement & {_flatpickr?: Instance}>(
		null,
	);
	const toInputRef = useRef<HTMLInputElement & {_flatpickr?: Instance}>(null);
	const pickersRef = useRef<DatePickers | null>(null);

	// The dates can be typed until the calendars are there.
	const attachDatePickers = useLazyModule(
		datePickersModule,
		true,
	)?.attachDatePickers;

	useEffect(() => {
		const fromInput = fromInputRef.current;
		const toInput = toInputRef.current;
		if (!attachDatePickers || !fromInput || !toInput) {
			return;
		}

		let pickers: DatePickers | undefined;
		// A calendar only keeps dates that it understands and allows, and its
		// field takes no more typing. Until then the fields stay as they are.
		const attach = () => {
			if (pickers || isBeingTyped(fromInput) || isBeingTyped(toInput)) {
				return;
			}
			const from = parseDate(fromInput.value);
			const to = parseDate(toInput.value);
			if (from && to && from > to) {
				return;
			}

			const {activeElement} = document;
			pickers = attachDatePickers(fromInput, toInput);
			setPickerDates(
				pickers,
				toLocalCalendarDate(from?.toISOString()),
				toLocalCalendarDate(to?.toISOString()),
			);
			pickersRef.current = pickers;

			if (activeElement === fromInput) {
				pickers.from.open();
			} else if (activeElement === toInput) {
				pickers.to.open();
			}
		};
		const onBlur = ({relatedTarget}: FocusEvent) => {
			// Otherwise the other field is about to get the focus.
			if (relatedTarget !== fromInput && relatedTarget !== toInput) {
				attach();
			}
		};

		attach();
		for (const input of [fromInput, toInput]) {
			input.addEventListener("focus", attach);
			input.addEventListener("blur", onBlur);
		}

		return () => {
			for (const input of [fromInput, toInput]) {
				input.removeEventListener("focus", attach);
				input.removeEventListener("blur", onBlur);
			}
			pickersRef.current = null;
			pickers?.from.destroy();
			pickers?.to.destroy();
		};
	}, [attachDatePickers]);

	const shownDatesRef = useRef({fromDate, toDate});
	useEffect(() => {
		// The fields start with these dates. A visitor may have changed them
		// since, also in the HTML of the server before this code was there.
		const isFromNew = shownDatesRef.current.fromDate !== fromDate;
		const isToNew = shownDatesRef.current.toDate !== toDate;
		if (!isFromNew && !isToNew) {
			return;
		}
		shownDatesRef.current = {fromDate, toDate};
		fromInputRef.current?.setCustomValidity("");
		toInputRef.current?.setCustomValidity("");

		if (pickersRef.current) {
			setPickerDates(
				pickersRef.current,
				toLocalCalendarDate(fromDate),
				toLocalCalendarDate(toDate),
			);
			return;
		}
		if (fromInputRef.current && isFromNew) {
			fromInputRef.current.value = formatDate(fromDate);
		}
		if (toInputRef.current && isToNew) {
			toInputRef.current.value = formatDate(toDate);
		}
	}, [fromDate, toDate]);

	const isMatomoEnabled = useContext(MatomoEnabledContext);
	const onSubmit = useCallback(
		(e: FormEvent<HTMLFormElement>) => {
			e.preventDefault();

			const fromInput = fromInputRef.current;
			const toInput = toInputRef.current;
			if (!fromInput || !toInput) {
				return;
			}

			// get values
			const myFromDate = parseDate(fromInput.value);
			const myToDate = parseDate(toInput.value);

			// Only typed dates can be wrong. The browser shows the message until
			// the visitor types again.
			const wrongInput = [fromInput, toInput].find(
				({value}) => value.trim() !== "" && !parseDate(value),
			);
			if (wrongInput) {
				wrongInput.setCustomValidity(
					translate("ui.time-filter.invalid-date"),
				);
				wrongInput.reportValidity();
				return;
			}
			if (myFromDate && myToDate && myFromDate > myToDate) {
				toInput.setCustomValidity(
					translate("ui.time-filter.invalid-range"),
				);
				toInput.reportValidity();
				return;
			}

			dispatch(
				mergeFilterOptions(TIME_FILTER, {
					fromDate: myFromDate && myFromDate.toISOString(),
					toDate: myToDate && myToDate.toISOString(),
				}),
			);

			if (isMatomoEnabled) {
				trackEvent("Mapsight", "Filtered");
			}
		},
		[dispatch, isMatomoEnabled, translate],
	);

	const clearValidity = () => {
		fromInputRef.current?.setCustomValidity("");
		toInputRef.current?.setCustomValidity("");
	};

	const onReset = useCallback(
		(_e: MouseEvent<HTMLButtonElement>) => {
			[fromInputRef.current, toInputRef.current].forEach((element) => {
				if (!element) {
					return;
				}
				element.value = "";
				element.setCustomValidity("");
				element._flatpickr?.clear();
				element._flatpickr?.set("minDate", undefined);
				element._flatpickr?.set("maxDate", undefined);
			});

			dispatch(
				mergeFilterOptions(TIME_FILTER, {
					fromDate: null,
					toDate: null,
				}),
			);

			if (isMatomoEnabled) {
				trackEvent("Mapsight", "FilterCleared");
			}
		},
		[dispatch, isMatomoEnabled],
	);

	return (
		<form onSubmit={onSubmit} className="ms3-timefilter">
			<Heading as={Headline}>{translate("ui.time-filter.span")}</Heading>
			<p>
				<label htmlFor={fromId}>
					<span className="ms3-visuallyhidden">
						{translate("from")}
					</span>
					<input
						id={fromId}
						name={NAME_FROM}
						defaultValue={formatDate(fromDate)}
						onChange={clearValidity}
						ref={fromInputRef}
					/>
				</label>

				<span aria-hidden="true">-</span>

				<label htmlFor={toId}>
					<span className="ms3-visuallyhidden">
						{translate("to")}
					</span>
					<input
						id={toId}
						name={NAME_TO}
						defaultValue={formatDate(toDate)}
						onChange={clearValidity}
						ref={toInputRef}
					/>
				</label>

				<button
					type="button"
					className="ms3-filter-button ms3-filter-button--secondary"
					onClick={onReset}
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
