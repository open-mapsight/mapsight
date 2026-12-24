import type {BucketMetric, ChartSeries} from "../types";

export interface SeriesTableRow {
	stationId: number;
	date: number;
	/** One entry per metric, `null` where the station has no value. */
	values: Array<number | null>;
}

export function getSeriesMetrics(
	series: readonly ChartSeries[],
): BucketMetric[] {
	return [...new Set(series.map(({metric}) => metric))];
}

/**
 * Rows like the CSV export: station by station, each in order of time, with one value per metric.
 * Works on the measurements instead of the merged chart data, so it has no rows for gaps and keeps
 * both readings of the hour that repeats when clocks go back.
 */
export function buildTableRows(
	series: readonly ChartSeries[],
	metrics: readonly BucketMetric[] = getSeriesMetrics(series),
): SeriesTableRow[] {
	const rowsByStation = new Map<number, Map<string, SeriesTableRow>>();

	for (const {stationId, metric, values} of series) {
		const rows =
			rowsByStation.get(stationId) ?? new Map<string, SeriesTableRow>();
		rowsByStation.set(stationId, rows);
		const column = metrics.indexOf(metric);
		let previousDate: number | undefined;
		let repetition = 0;

		for (const entry of values) {
			const date = entry.date.getTime();
			if (!Number.isFinite(date)) {
				continue;
			}

			repetition = date === previousDate ? repetition + 1 : 0;
			previousDate = date;
			const key = `${date}/${repetition}`;
			let row = rows.get(key);
			if (row === undefined) {
				row = {stationId, date, values: metrics.map(() => null)};
				rows.set(key, row);
			}
			row.values[column] = Number.isFinite(entry.value)
				? entry.value
				: null;
		}
	}

	return [...rowsByStation.values()].flatMap((rows) =>
		[...rows.values()].sort((a, b) => a.date - b.date),
	);
}
