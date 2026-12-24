import type {ChartSeries, DataResolution} from "../types";

export type ChartDataRow = {date: number} & Record<string, number | null>;

const MAX_GAP_ROWS = 5_000;

const DAY_MS = 24 * 60 * 60_000;

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Step a bucket timestamp; calendar resolutions step in UTC or local date fields. */
function stepTimestamp(
	timestamp: number,
	resolution: DataResolution,
	steps: number,
	utc: boolean,
): number {
	const date = new Date(timestamp);
	switch (resolution) {
		case "5min":
			return timestamp + steps * 5 * 60_000;
		case "15min":
			return timestamp + steps * 15 * 60_000;
		case "hourly":
			return timestamp + steps * 60 * 60_000;
		case "daily":
		case "weekly": {
			const days = steps * (resolution === "weekly" ? 7 : 1);
			return utc
				? timestamp + days * DAY_MS
				: date.setDate(date.getDate() + days);
		}
		case "monthly":
		case "yearly": {
			const year = utc ? date.getUTCFullYear() : date.getFullYear();
			const month = utc ? date.getUTCMonth() : date.getMonth();
			const day = utc ? date.getUTCDate() : date.getDate();
			const targetMonth =
				month + steps * (resolution === "monthly" ? 1 : 12);
			const lastDay = daysInMonth(year, targetMonth);
			const targetDay =
				resolution === "monthly" && day === daysInMonth(year, month)
					? lastDay
					: Math.min(day, lastDay);
			return utc
				? date.setUTCFullYear(year, targetMonth, targetDay)
				: date.setFullYear(year, targetMonth, targetDay);
		}
	}
}

/**
 * Timestamps of missing buckets between two rows. API datetimes are parsed into UTC fields, while
 * direct consumers may pass local dates. Calendar buckets start at midnight in their own fields, so
 * steps use UTC fields first for UTC midnights and local fields otherwise, switching only if the
 * other fields reach `to` exactly. Either way, DST changes do not create spurious gaps.
 */
function missingBuckets(
	from: number,
	to: number,
	resolution: DataResolution,
	limit: number,
): number[] {
	const fixedStep =
		resolution === "5min" ||
		resolution === "15min" ||
		resolution === "hourly";
	const utcFirst =
		from % DAY_MS === 0 && new Date(from).getTimezoneOffset() !== 0;
	let preferred: number[] | undefined;
	for (const utc of [utcFirst, !utcFirst]) {
		const dates: number[] = [];
		let next = stepTimestamp(from, resolution, 1, utc);
		while (next < to && dates.length < limit) {
			dates.push(next);
			next = stepTimestamp(from, resolution, dates.length + 1, utc);
		}
		if (next === to || fixedStep) return dates;
		preferred ??= dates;
	}
	return preferred!;
}

/**
 * Merge series into chart rows. With a `resolution`, missing buckets become null rows so lines
 * break at gaps; without one, rows are only created for existing timestamps.
 */
export function mergeSeriesData(
	series: readonly ChartSeries[],
	resolution: DataResolution | undefined,
): ChartDataRow[] {
	const byTimestamp = new Map<number, ChartDataRow>();
	const emptyValues = Object.fromEntries(series.map(({key}) => [key, null]));
	const createRow = (date: number): ChartDataRow => ({...emptyValues, date});
	const latestSourceRows = new Map<string, number>();

	for (const entry of series) {
		for (const {date, value, row: sourceRow} of entry.values) {
			const ts = date.getTime();
			if (!Number.isFinite(ts)) continue;
			const row = byTimestamp.get(ts) ?? createRow(ts);
			if (sourceRow !== undefined) {
				// Of two readings with the same time, show the later one with all its metrics.
				const id = `${entry.stationId}/${ts}`;
				const latest = latestSourceRows.get(id) ?? sourceRow;
				if (sourceRow < latest) continue;
				if (sourceRow > latest) {
					for (const {key, stationId} of series) {
						if (stationId === entry.stationId) row[key] = null;
					}
				}
				latestSourceRows.set(id, sourceRow);
			}
			row[entry.key] = Number.isFinite(value) ? value : null;
			byTimestamp.set(ts, row);
		}
	}

	const rows = [...byTimestamp.values()].sort((a, b) => a.date - b.date);
	if (resolution === undefined) return rows;
	const result: ChartDataRow[] = [];
	let gapRows = 0;
	for (const [index, row] of rows.entries()) {
		const previous = rows[index - 1];
		if (previous !== undefined) {
			// Always retain a break marker, even after the expansion budget is used.
			const missing = missingBuckets(
				previous.date,
				row.date,
				resolution,
				Math.max(1, MAX_GAP_ROWS - gapRows),
			);
			for (const date of missing) result.push(createRow(date));
			gapRows += missing.length;
		}
		result.push(row);
	}
	return result;
}
