import type {BucketMetric, ChartSeries, StationValue} from "../types";

export interface SeriesTableRow {
	stationId: number;
	date: number;
	/** One entry per metric, `null` where the station has no value. */
	values: Array<number | null>;
}

interface Measurement {
	/** The same for all metrics of one row. */
	key: number | string;
	/** Where the row belongs if only one metric has it. */
	position: number;
	date: number;
	value: number | null;
}

interface KeyedRow extends Pick<Measurement, "key" | "position"> {
	row: SeriesTableRow;
}

export function getSeriesMetrics(
	series: readonly ChartSeries[],
): BucketMetric[] {
	return [...new Set(series.map(({metric}) => metric))];
}

/** Whether the rows of the API response are known. They are not for values from several responses. */
function hasSourceRows({values}: ChartSeries): boolean {
	let previous = -1;
	return values.every(({row = -1}) => {
		const isNext = row > previous;
		previous = row;
		return isNext;
	});
}

function getMeasurements(
	values: readonly StationValue[],
	usesSourceRows: boolean,
): Measurement[] {
	const repetitions = new Map<number, number>();
	const measurements: Measurement[] = [];

	for (const entry of values) {
		const date = entry.date.getTime();
		if (!Number.isFinite(date)) {
			continue;
		}

		const position = usesSourceRows ? entry.row! : date;
		let key: Measurement["key"] = position;
		if (!usesSourceRows) {
			const repetition = repetitions.get(date) ?? 0;
			repetitions.set(date, repetition + 1);
			key = repetition === 0 ? date : `${date}#${repetition}`;
		}
		measurements.push({
			key,
			position,
			date,
			value: Number.isFinite(entry.value) ? entry.value : null,
		});
	}

	return measurements;
}

/** Add the values of a metric to the rows of a station without changing the order of either. */
function addMetric(
	rows: readonly KeyedRow[],
	measurements: readonly Measurement[],
	column: number,
	createRow: (date: number) => SeriesTableRow,
): KeyedRow[] {
	const indexByKey = new Map(rows.map(({key}, index) => [key, index]));
	const sharedKeys = new Set(
		measurements.map(({key}) => key).filter((key) => indexByKey.has(key)),
	);
	const result: KeyedRow[] = [];
	let next = 0;

	for (const {key, position, date, value} of measurements) {
		const index = indexByKey.get(key);
		let row: SeriesTableRow;

		if (index === undefined) {
			while (
				next < rows.length &&
				!sharedKeys.has(rows[next]!.key) &&
				rows[next]!.position < position
			) {
				result.push(rows[next++]!);
			}
			row = createRow(date);
			result.push({key, position, row});
		} else {
			while (next <= index) {
				result.push(rows[next++]!);
			}
			row = rows[index]!.row;
		}

		row.values[column] = value;
	}

	return result.concat(rows.slice(next));
}

/**
 * Rows like the CSV export: station by station, each in the order of its values, with one value
 * per metric. Works on the measurements instead of the merged chart data, so it has no rows for
 * gaps and keeps all readings of the hour that repeats when clocks go back.
 */
export function buildTableRows(
	series: readonly ChartSeries[],
	metrics: readonly BucketMetric[] = getSeriesMetrics(series),
): SeriesTableRow[] {
	const stationIds = [...new Set(series.map(({stationId}) => stationId))];

	return stationIds.flatMap((stationId) => {
		const stationSeries = series.filter(
			(entry) => entry.stationId === stationId,
		);
		const usesSourceRows = stationSeries.every(hasSourceRows);
		const createRow = (date: number): SeriesTableRow => ({
			stationId,
			date,
			values: metrics.map(() => null),
		});
		let rows: KeyedRow[] = [];

		for (const {metric, values} of stationSeries) {
			rows = addMetric(
				rows,
				getMeasurements(values, usesSourceRows),
				metrics.indexOf(metric),
				createRow,
			);
		}

		return rows.map(({row}) => row);
	});
}
