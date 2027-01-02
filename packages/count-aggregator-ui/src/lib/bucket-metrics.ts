import type {
	BucketMetric,
	DataValuePoint,
} from "@mapsight/count-aggregator-api";

const BUCKET_METRICS = [
	"sum",
	"mean",
	"min",
	"max",
	"last",
] as const satisfies readonly BucketMetric[];

export function chartSeriesKey(
	stationId: number,
	metric: BucketMetric,
): string {
	return `station_${stationId}_${metric}`;
}

export function resolveBucketValue(
	point: DataValuePoint,
	metric: BucketMetric,
): number | null {
	const direct = point[metric];
	if (typeof direct === "number") {
		return direct;
	}

	// `value` repeats the default metric of the station type. Next to named
	// metrics it would pass off that metric as the missing one.
	const hasNamedMetrics = BUCKET_METRICS.some((name) => name in point);
	return hasNamedMetrics ? null : (point.value ?? null);
}

export function normalizeSelectedMetrics(
	selectedMetrics: readonly BucketMetric[] | undefined,
	fallbackMetric: BucketMetric,
): readonly BucketMetric[] {
	if (selectedMetrics !== undefined && selectedMetrics.length > 0) {
		return selectedMetrics;
	}

	return [fallbackMetric];
}
