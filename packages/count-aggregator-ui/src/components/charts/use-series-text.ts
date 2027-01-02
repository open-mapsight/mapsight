import {useMemo} from "react";

import {
	useAppConfig,
	useCountAggregatorI18n,
	useFormatLocale,
} from "../../context/count-aggregator-provider.js";
import {
	createSeriesLabels,
	createTimeFormatter,
	describeSubject,
	formatPeriod,
	getTimeRange,
} from "../../lib/chart-text.js";
import {getTooltipDateFormat} from "../../lib/dates.js";
import {
	createMetricValueFormatter,
	metricValueFormatFromAppConfig,
} from "../../lib/format-metric-value.js";
import {getMetricLabels} from "../../lib/i18n.js";
import {getSeriesMetrics} from "../../lib/series-table.js";
import type {BucketMetric, TimeSeriesTextProps} from "../../types";

/** Texts that the chart, its summary and its table have in common. */
export function useSeriesText({
	appId,
	chartSeries,
	selectedMetrics,
	stationsById,
	resolution,
	startDate,
	endDate,
	dateFields = "local",
	rawValues = false,
}: TimeSeriesTextProps) {
	const appConfig = useAppConfig(appId);
	const {t} = useCountAggregatorI18n();
	const locale = useFormatLocale();
	const metricLabels = getMetricLabels(t);
	const metricName = (metric: BucketMetric) =>
		rawValues ? t("resolution.raw") : metricLabels[metric];
	const labels = createSeriesLabels({
		chartSeries,
		// Readings have no metric that could be selected.
		selectedMetrics: rawValues ? undefined : selectedMetrics,
		stationsById,
		metricName,
	});
	const timeRange = useMemo(() => getTimeRange(chartSeries), [chartSeries]);
	const timeFormatter = useMemo(() => {
		// Readings have a time of day, whatever the resolution of the axis is.
		const format = getTooltipDateFormat(rawValues ? "5min" : resolution);
		return createTimeFormatter(
			locale,
			timeRange.needsSeconds && format.minute !== undefined
				? {...format, second: "2-digit"}
				: format,
			dateFields,
		);
	}, [dateFields, locale, rawValues, resolution, timeRange.needsSeconds]);
	const numberFormatter = useMemo(
		() => new Intl.NumberFormat(locale),
		[locale],
	);
	const formatValue = useMemo(
		() =>
			createMetricValueFormatter(
				metricValueFormatFromAppConfig(appConfig),
				locale,
			),
		[appConfig, locale],
	);

	const periodOptions = {resolution, dateFields, locale, t};
	// The values say what is shown; without any, the axis does.
	const period =
		formatPeriod(timeRange.startDate, timeRange.endDate, periodOptions) ??
		formatPeriod(startDate, endDate, periodOptions);

	return {
		t,
		locale,
		labels,
		metricName,
		formatTime: (time: number) => timeFormatter.format(time),
		formatValue,
		period,
		formatCount: (count: number) => numberFormatter.format(count),
		subject: describeSubject({
			stationLabels: [
				...new Set(chartSeries?.map(({stationId}) => stationId)),
			].map(labels.station),
			metricNames: getSeriesMetrics(chartSeries ?? []).map(metricName),
			period,
			locale,
			t,
		}),
	};
}
