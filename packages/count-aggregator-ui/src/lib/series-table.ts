import type {BucketMetric, ChartSeries} from "../types";
import {findRepeatedTimes, getHour} from "./repeated-times.js";

export interface SeriesTableRow {
	stationId: number;
	date: number;
	/** One entry per metric, `null` where the station has no value. */
	values: Array<number | null>;
}

interface Measurement {
	date: number;
	value: number | null;
	isRepeated: boolean;
}

export function getSeriesMetrics(
	series: readonly ChartSeries[],
): BucketMetric[] {
	return [...new Set(series.map(({metric}) => metric))];
}

function getMeasurements(series: ChartSeries): Measurement[] {
	const values = series.values.filter(({date}) =>
		Number.isFinite(date.getTime()),
	);
	const times = values.map(({date}) => date.getTime());
	// The mappers know all rows of the response, also those without a value of this metric.
	const repeated = values.some(({isRepeated}) => isRepeated !== undefined)
		? values.map(({isRepeated = false}) => isRepeated)
		: findRepeatedTimes(times);

	return values.map(({value}, index) => ({
		date: times[index]!,
		value: Number.isFinite(value) ? value : null,
		isRepeated: repeated[index]!,
	}));
}

/**
 * Rows like the CSV export: station by station, each in order of time, with one value per metric.
 * Works on the measurements instead of the merged chart data, so it has no rows for gaps and keeps
 * both passes of the hour that repeats when clocks go back, one after the other.
 */
export function buildTableRows(
	series: readonly ChartSeries[],
	metrics: readonly BucketMetric[] = getSeriesMetrics(series),
): SeriesTableRow[] {
	const stationIds = [...new Set(series.map(({stationId}) => stationId))];

	return stationIds.flatMap((stationId) => {
		const rows = new Map<
			string,
			Pick<Measurement, "isRepeated"> & {row: SeriesTableRow}
		>();

		for (const entry of series) {
			if (entry.stationId !== stationId) {
				continue;
			}
			const column = metrics.indexOf(entry.metric);
			const occurrences = new Map<string, number>();
			for (const {date, value, isRepeated} of getMeasurements(entry)) {
				const pass = `${date}/${isRepeated}`;
				const occurrence = occurrences.get(pass) ?? 0;
				occurrences.set(pass, occurrence + 1);
				const key = `${pass}/${occurrence}`;
				let item = rows.get(key);
				if (item === undefined) {
					const values = metrics.map(() => null);
					item = {isRepeated, row: {stationId, date, values}};
					rows.set(key, item);
				}
				item.row.values[column] = value;
			}
		}

		return [...rows.values()]
			.sort(
				(a, b) =>
					getHour(a.row.date) - getHour(b.row.date) ||
					Number(a.isRepeated) - Number(b.isRepeated) ||
					a.row.date - b.row.date,
			)
			.map(({row}) => row);
	});
}
