import {
	type BucketMetric,
	type DataValuePoint,
	type TimeSeriesResponse,
	parseLocalDateTime,
} from "@mapsight/count-aggregator-api";

import type {StationValue} from "../types";
import {resolveBucketValue} from "./bucket-metrics.js";
import {findRepeatedTimes} from "./repeated-times.js";

export function mapDataValuePointsToChartPoints(
	points: readonly DataValuePoint[],
	metric: BucketMetric,
	mapValue: (value: number) => number = (value) => value,
): StationValue[] {
	const values: StationValue[] = [];
	const dates = points.map(({datetime}) => parseLocalDateTime(datetime));
	const repeated = findRepeatedTimes(dates.map((date) => date.getTime()));

	for (const [index, point] of points.entries()) {
		const rawValue = resolveBucketValue(point, metric);
		if (rawValue === null) {
			continue;
		}

		values.push({
			date: dates[index]!,
			value: mapValue(rawValue),
			...(repeated[index] ? {isRepeated: true} : {}),
		});
	}

	return values;
}

export function mapTimeSeriesToChartPoints(
	series: TimeSeriesResponse,
	metric: BucketMetric,
	mapValue?: (value: number) => number,
): StationValue[] {
	return mapDataValuePointsToChartPoints(series.values, metric, mapValue);
}
