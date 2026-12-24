import type {
	BucketMetric,
	ChartSeries,
	DataResolution,
	Station,
} from "../types";
import type {DateFields} from "./dates.js";
import type {CountAggregatorTranslate} from "./i18n.js";
import {getSeriesMetrics} from "./series-table.js";
import {buildStationLabels} from "./stations.js";

const MAX_STATIONS_IN_SUBJECT = 3;

export function createTimeFormatter(
	locale: string,
	options: Intl.DateTimeFormatOptions,
	dateFields: DateFields,
): Intl.DateTimeFormat {
	return new Intl.DateTimeFormat(locale, {
		...options,
		timeZone: dateFields === "utc" ? "UTC" : undefined,
	});
}

/** Labels of stations and series, the same for the chart, its summary and its table. */
export function createSeriesLabels({
	chartSeries = [],
	selectedMetrics,
	stationsById,
	metricName,
}: {
	chartSeries: readonly ChartSeries[] | undefined;
	selectedMetrics: readonly BucketMetric[] | undefined;
	stationsById: Map<number, Station> | undefined;
	metricName: (metric: BucketMetric) => string;
}): {
	station: (stationId: number) => string;
	series: (series: Pick<ChartSeries, "stationId" | "metric">) => string;
} {
	const stationLabels = buildStationLabels(stationsById?.values() ?? []);
	const showMetric =
		(selectedMetrics ?? getSeriesMetrics(chartSeries)).length > 1 ||
		new Set(chartSeries.map(({stationId}) => stationId)).size !==
			chartSeries.length;
	const station = (stationId: number) =>
		stationLabels.get(stationId) ?? String(stationId);

	return {
		station,
		series: ({stationId, metric}) =>
			showMetric
				? `${station(stationId)} (${metricName(metric)})`
				: station(stationId),
	};
}

/** First and last time of the values, and whether some of them differ only in seconds. */
export function getTimeRange(series: readonly ChartSeries[] = []): {
	startDate: Date;
	endDate: Date;
	needsSeconds: boolean;
} {
	let start = Number.NaN;
	let end = Number.NaN;
	let needsSeconds = false;
	const timeByMinute = new Map<number, number>();

	for (const {values} of series) {
		for (const {date} of values) {
			const time = date.getTime();
			if (!Number.isFinite(time)) continue;

			start = time >= start ? start : time;
			end = time <= end ? end : time;

			const minute = Math.floor(time / 60_000);
			needsSeconds ||= (timeByMinute.get(minute) ?? time) !== time;
			timeByMinute.set(minute, time);
		}
	}

	return {startDate: new Date(start), endDate: new Date(end), needsSeconds};
}

/** The period in words, or `undefined` without valid dates. */
export function formatPeriod(
	startDate: Date | undefined,
	endDate: Date | undefined,
	{
		resolution,
		dateFields,
		locale,
		t,
	}: {
		resolution: DataResolution | undefined;
		dateFields: DateFields;
		locale: string;
		t: CountAggregatorTranslate;
	},
): string | undefined {
	if (
		!Number.isFinite(startDate?.getTime()) ||
		!Number.isFinite(endDate?.getTime())
	) {
		return undefined;
	}

	const formatter = createTimeFormatter(
		locale,
		{
			year: "numeric",
			...(resolution === "yearly" ? {} : {month: "long"}),
			...(resolution === "yearly" || resolution === "monthly"
				? {}
				: {day: "numeric"}),
		},
		dateFields,
	);
	const start = formatter.format(startDate);
	const end = formatter.format(endDate);

	return start === end ? start : t("chart.period", {start, end});
}

/** What a chart or table shows: stations, metrics and period. */
export function describeSubject({
	stationLabels,
	metricNames = [],
	period,
	locale,
	t,
}: {
	stationLabels: readonly string[];
	metricNames?: readonly string[];
	period: string | undefined;
	locale: string;
	t: CountAggregatorTranslate;
}): string {
	const named = stationLabels.slice(0, MAX_STATIONS_IN_SUBJECT).join(", ");
	const more = stationLabels.length - MAX_STATIONS_IN_SUBJECT;

	return [
		more > 0
			? t("chart.moreStations", {
					stations: named,
					count: new Intl.NumberFormat(locale).format(more),
				})
			: named,
		metricNames.join(", "),
		period,
	]
		.filter(Boolean)
		.join("; ");
}
