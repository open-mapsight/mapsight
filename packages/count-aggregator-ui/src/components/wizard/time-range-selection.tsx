import {
	type ReactElement,
	memo,
	useCallback,
	useEffect,
	useMemo,
	useRef,
} from "react";
import Flatpickr from "react-flatpickr";

import {German as flatpickrGermanLocale} from "flatpickr-ce/dist/l10n/de";
import type {Instance as FlatpickrInstance} from "flatpickr-ce/dist/types/instance";

import {useCountAggregatorI18n} from "../../context/count-aggregator-provider.js";
import {useCountAggregatorPortal} from "../../context/count-aggregator-root.js";
import {
	dateToYmd,
	getDaysAgo,
	getFirstDayOfLastYear,
	getFirstDayOfMonth,
	getFirstDayOfYear,
	getLastDayOfLastYear,
	getLastDayOfMonth,
	getLastDayOfYear,
	getToday,
} from "../../lib/dates.js";
import {alignFlatpickrInstance} from "../../lib/flatpickr-position.js";
import {WizardButton} from "./wizard-button.js";

const dateInputClassName =
	"msca:border msca:border-(--msca-color-border) msca:rounded msca:p-1 msca:w-28 msca:text-left msca:bg-(--msca-color-surface)";

function DateInput({
	value,
	onChange,
	minDate,
	maxDate,
}: {
	value: Date;
	onChange: (date: Date) => void;
	minDate?: Date;
	maxDate?: Date;
}): ReactElement {
	const portalTarget = useCountAggregatorPortal();
	const {locale} = useCountAggregatorI18n();
	const instanceRef = useRef<FlatpickrInstance | null>(null);

	const alignCalendar = useCallback(() => {
		if (instanceRef.current !== null) {
			alignFlatpickrInstance(instanceRef.current);
		}
	}, []);

	const stopAligning = useCallback(() => {
		window.removeEventListener("scroll", alignCalendar, true);
	}, [alignCalendar]);

	useEffect(() => stopAligning, [stopAligning]);

	const flatpickrProps = useMemo(
		() => ({
			value,
			name: "date",
			className: dateInputClassName,
			options: {
				appendTo: portalTarget,
				minDate,
				maxDate,
				...(locale === "de" ? {locale: flatpickrGermanLocale} : {}),
				dateFormat: "Y-m-d",
				altInput: true,
				altInputClass: dateInputClassName,
				altFormat: locale === "de" ? "d.m.Y" : "Y-m-d",
				// Runs inside Flatpickr's closed-over positionCalendar, including resize.
				position: alignFlatpickrInstance,
				onReady: (
					_dates: Date[],
					_dateStr: string,
					instance: FlatpickrInstance,
				) => {
					instanceRef.current = instance;
				},
				onOpen: (
					_dates: Date[],
					_dateStr: string,
					instance: FlatpickrInstance,
				) => {
					instanceRef.current = instance;
					alignFlatpickrInstance(instance);
					window.addEventListener("scroll", alignCalendar, true);
				},
				onClose: stopAligning,
				onMonthChange: (
					_dates: Date[],
					_dateStr: string,
					instance: FlatpickrInstance,
				) => {
					alignFlatpickrInstance(instance);
				},
				onYearChange: (
					_dates: Date[],
					_dateStr: string,
					instance: FlatpickrInstance,
				) => {
					alignFlatpickrInstance(instance);
				},
			},
			onChange: (dates: Date[]) => {
				const nextDate = dates[0];
				if (nextDate !== undefined) {
					onChange(nextDate);
				}
			},
		}),
		[
			value,
			onChange,
			minDate,
			maxDate,
			portalTarget,
			locale,
			alignCalendar,
			stopAligning,
		],
	);

	return <Flatpickr {...flatpickrProps} />;
}

export const TimeRangeSelection = memo(function TimeRangeSelection({
	startDate,
	setStartDate,
	endDate,
	setEndDate,
}: {
	startDate: Date;
	setStartDate: (date: Date) => void;
	endDate: Date;
	setEndDate: (date: Date) => void;
}): ReactElement {
	const {t} = useCountAggregatorI18n();
	const presetButtons = useMemo(() => {
		const definitions = [
			{
				label: t("dateRange.today"),
				onClick: () => {
					const today = getToday();
					setStartDate(today);
					setEndDate(today);
				},
			},
			{
				label: t("dateRange.last7Days"),
				onClick: () => {
					setStartDate(getDaysAgo(6));
					setEndDate(getToday());
				},
			},
			{
				label: t("dateRange.last30Days"),
				onClick: () => {
					setStartDate(getDaysAgo(29));
					setEndDate(getToday());
				},
			},
			{
				label: t("dateRange.lastYear"),
				onClick: () => {
					setStartDate(getFirstDayOfLastYear());
					setEndDate(getLastDayOfLastYear());
				},
			},
			{
				label: t("dateRange.lastMonth"),
				onClick: () => {
					let month = new Date().getMonth() - 1;
					let year = new Date().getFullYear();
					if (month === -1) {
						month = 11;
						year -= 1;
					}

					setStartDate(getFirstDayOfMonth(month + 1, year));
					setEndDate(getLastDayOfMonth(month + 1, year));
				},
			},
			{
				label: t("dateRange.currentYear"),
				onClick: () => {
					setStartDate(getFirstDayOfYear());
					setEndDate(getLastDayOfYear());
				},
			},
			{
				label: t("dateRange.currentMonth"),
				onClick: () => {
					setStartDate(getFirstDayOfMonth());
					setEndDate(getLastDayOfMonth());
				},
			},
		];

		return definitions.map(({label, onClick}) => (
			<WizardButton key={label} type="button" onClick={onClick}>
				{label}
			</WizardButton>
		));
	}, [setStartDate, setEndDate, t]);

	return (
		<>
			<div className="msca:flex msca:flex-wrap msca:items-center msca:gap-x-4 msca:gap-y-2">
				<label className="msca:flex msca:items-center msca:gap-2">
					<span>{t("dateRange.from")}</span>
					<DateInput
						value={startDate}
						onChange={setStartDate}
						maxDate={endDate}
					/>
				</label>
				<label className="msca:flex msca:items-center msca:gap-2">
					<span>{t("dateRange.toInclusive")}</span>
					<DateInput
						value={endDate}
						onChange={setEndDate}
						minDate={startDate}
					/>
				</label>
			</div>

			<div className="msca:mt-3 msca:text-sm msca:text-gray-700">
				<span>{t("dateRange.suggestions")}</span>
				<div className="msca:mt-2 msca:flex msca:flex-wrap msca:gap-2">
					{presetButtons}
				</div>
			</div>
		</>
	);
});

export const CalendarLinks = memo(function CalendarLinks({
	startDate,
	endDate,
	calendarBaseUrl,
}: {
	startDate: Date | null;
	endDate: Date | null;
	calendarBaseUrl: string;
}): ReactElement {
	const {t} = useCountAggregatorI18n();
	const linkClassName =
		"msca:rounded msca:border msca:border-(--msca-color-border) msca:bg-(--msca-color-surface) msca:px-3 msca:py-1";

	return (
		<div className="msca:mt-5 msca:flex msca:select-none msca:flex-row msca:gap-5 msca:text-sm">
			{startDate !== null ? (
				<a
					href={`${calendarBaseUrl}/${dateToYmd(startDate)}`}
					className={linkClassName}
				>
					{t("calendar.start")}
				</a>
			) : null}
			{endDate !== null ? (
				<a
					href={`${calendarBaseUrl}/${dateToYmd(endDate)}`}
					className={linkClassName}
				>
					{t("calendar.end")}
				</a>
			) : null}
			{startDate === null && endDate === null ? (
				<a href={calendarBaseUrl} className={linkClassName}>
					{t("calendar.open")}
				</a>
			) : null}
		</div>
	);
});
