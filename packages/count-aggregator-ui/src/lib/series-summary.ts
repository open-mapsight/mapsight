import type {StationValue} from "../types";

export interface SeriesExtreme {
	value: number;
	/** Timestamp of the earliest point with this value. */
	date: number;
	/** How many points have this value. */
	count: number;
}

export interface SeriesSummary {
	count: number;
	total: number;
	max: SeriesExtreme;
	min: SeriesExtreme;
}

function updateExtreme(
	extreme: SeriesExtreme,
	value: number,
	date: number,
	isBeyond: boolean,
): void {
	if (isBeyond) {
		Object.assign(extreme, {value, date, count: 1});
	} else if (value === extreme.value) {
		extreme.date = Math.min(extreme.date, date);
		extreme.count += 1;
	}
}

/** Total, highest and lowest value of a series; `undefined` without any usable value. */
export function summarizeValues(
	values: readonly StationValue[],
): SeriesSummary | undefined {
	let summary: SeriesSummary | undefined;

	for (const entry of values) {
		const {value} = entry;
		const date = entry.date.getTime();
		if (!Number.isFinite(value) || !Number.isFinite(date)) {
			continue;
		}

		if (summary === undefined) {
			summary = {
				count: 1,
				total: value,
				max: {value, date, count: 1},
				min: {value, date, count: 1},
			};
			continue;
		}

		summary.count += 1;
		summary.total += value;
		updateExtreme(summary.max, value, date, value > summary.max.value);
		updateExtreme(summary.min, value, date, value < summary.min.value);
	}

	return summary;
}
