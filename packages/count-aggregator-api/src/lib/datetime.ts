import type {TimeSeriesResponse} from "../types.js";

export const LOCAL_DATE_TIME_PATTERN =
	/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

export function parseLocalDateTime(value: string): Date {
	const match = LOCAL_DATE_TIME_PATTERN.exec(value);
	if (match === null) {
		throw new Error(
			`Expected local datetime "Y-m-d H:i:s", got "${value}"`,
		);
	}

	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const hours = Number(match[4]);
	const minutes = Number(match[5]);
	const seconds = Number(match[6]);

	const date = new Date(
		Date.UTC(year, month - 1, day, hours, minutes, seconds, 0),
	);

	if (
		Number.isNaN(date.getTime()) ||
		date.getUTCFullYear() !== year ||
		date.getUTCMonth() + 1 !== month ||
		date.getUTCDate() !== day ||
		date.getUTCHours() !== hours ||
		date.getUTCMinutes() !== minutes ||
		date.getUTCSeconds() !== seconds
	) {
		throw new Error(
			`Invalid local datetime "${value}": calendar date or time out of range`,
		);
	}

	return date;
}

function isValidLocalDateTime(value: string): boolean {
	try {
		parseLocalDateTime(value);
		return true;
	} catch {
		return false;
	}
}

export function assertLocalDateTimeFields(series: TimeSeriesResponse): void {
	for (const field of [
		"fromDateTime",
		"toDateTime",
		"lastDateTime",
	] as const) {
		if (!isValidLocalDateTime(series[field])) {
			throw new Error(
				`Expected ${field} to be a valid local datetime in Y-m-d H:i:s format, got "${series[field]}"`,
			);
		}
	}

	for (const point of series.values) {
		const datetime = point.datetime;
		if (datetime === undefined) {
			throw new Error("Expected values[].datetime to be present");
		}

		if (!isValidLocalDateTime(datetime)) {
			throw new Error(
				`Expected values[].datetime to be a valid local datetime in Y-m-d H:i:s format, got "${datetime}"`,
			);
		}
	}
}
