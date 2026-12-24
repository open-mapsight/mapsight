import type {DataResolution} from "../types";

export function dateToYmd(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");

	return `${year}-${month}-${day}`;
}

export function ymdToDate(input: string): Date {
	const [y, m, d] = input.split("-").map((part) => parseInt(part, 10));
	return new Date(y!, m! - 1, d);
}

export function getFirstDayOfMonth(
	month = new Date().getMonth() + 1,
	year = new Date().getFullYear(),
): Date {
	return new Date(year, month - 1);
}

export function getLastDayOfMonth(
	month = new Date().getMonth() + 1,
	year = new Date().getFullYear(),
): Date {
	const date = new Date(year, month - 1 + 1, 0, 12, 0, 0, 0);
	return new Date(year, month - 1, date.getDate());
}

export function getToday(): Date {
	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function getDaysAgo(days: number): Date {
	const today = getToday();
	return new Date(
		today.getFullYear(),
		today.getMonth(),
		today.getDate() - days,
	);
}

export function getFirstDayOfYear(): Date {
	const currYear = new Date().getFullYear();
	return new Date(currYear, 0);
}

export function getLastDayOfYear(): Date {
	const currYear = new Date().getFullYear();
	return new Date(currYear, 11, 31);
}

export function getFirstDayOfLastYear(): Date {
	const currYear = new Date().getFullYear();
	return new Date(currYear - 1, 0);
}

export function getLastDayOfLastYear(): Date {
	const currYear = new Date().getFullYear();
	return new Date(currYear - 1, 11, 31);
}

export function getTooltipDateFormat(
	resolution: DataResolution,
): Intl.DateTimeFormatOptions {
	switch (resolution) {
		case "5min":
		case "15min":
			return {
				weekday: "long",
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
				hour: "numeric",
				minute: "2-digit",
			};
		case "hourly":
			return {
				weekday: "long",
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
				hour: "numeric",
			};
		case "weekly":
			return {
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
			};
		case "monthly":
			return {month: "long", year: "numeric"};
		case "yearly":
			return {year: "numeric"};
		default:
			return {
				weekday: "long",
				day: "2-digit",
				month: "2-digit",
				year: "numeric",
			};
	}
}

/**
 * Which fields of a `Date` hold the time to show. The API sends the local time
 * of the station without an offset, and its dates carry that in UTC fields.
 */
export type DateFields = "utc" | "local";

/** Moves the local fields of a date, such as a picked day, to its UTC fields. */
export function localToUtcFields(date: Date): Date {
	return new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000);
}

export function formatChartAxisDate(
	timestamp: number,
	resolution: DataResolution,
	{
		range,
		dateFields = "utc",
		locale,
	}: {
		range?: {startDate: Date; endDate: Date};
		dateFields?: DateFields;
		locale?: string;
	} = {},
): string {
	const format = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat(locale, {
			...options,
			timeZone: dateFields === "utc" ? "UTC" : undefined,
		}).format(timestamp);

	switch (resolution) {
		case "monthly":
			return format({month: "short", year: "2-digit"});
		case "yearly":
			return format({year: "numeric"});
		case "5min":
		case "15min":
		case "hourly": {
			const time = {hour: "2-digit", minute: "2-digit"} as const;
			const [startYmd, endYmd] = [range?.startDate, range?.endDate].map(
				(date) => {
					if (!date || Number.isNaN(date.getTime())) {
						return undefined;
					}
					return dateFields === "utc"
						? date.toISOString().slice(0, 10)
						: dateToYmd(date);
				},
			);
			if (startYmd === endYmd) {
				return format(time);
			}
			const isSameYear = startYmd?.slice(0, 4) === endYmd?.slice(0, 4);
			return format({
				day: "numeric",
				month: "short",
				...time,
				...(isSameYear ? {} : {year: "2-digit"}),
			});
		}
		default:
			return format({day: "numeric", month: "short"});
	}
}
