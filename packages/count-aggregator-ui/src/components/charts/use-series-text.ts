import {useMemo} from "react";

import {
	useAppConfig,
	useCountAggregatorI18n,
} from "../../context/count-aggregator-provider.js";
import {
	createSeriesLabels,
	createTimeFormatter,
	describeSubject,
	formatPeriod,
} from "../../lib/chart-text.js";
import {getTooltipDateFormat} from "../../lib/dates.js";
import {
	createMetricValueFormatter,
	metricValueFormatFromAppConfig,
} from "../../lib/format-metric-value.js";
import {getMetricLabels} from "../../lib/i18n.js";
import {getSeriesMetrics} from "../../lib/series-table.js";
import {getDocumentLocale} from "../../lib/utils.js";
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
	const locale = getDocumentLocale();
	const metricLabels = getMetricLabels(t);
	const metricName = (metric: BucketMetric) =>
		rawValues ? t("resolution.raw") : metricLabels[metric];
	const labels = createSeriesLabels({
		chartSeries,
		selectedMetrics,
		stationsById,
		metricLabels,
	});
	const timeFormatter = useMemo(
		() =>
			createTimeFormatter(
				locale,
				getTooltipDateFormat(resolution),
				dateFields,
			),
		[dateFields, locale, resolution],
	);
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

	return {
		t,
		labels,
		metricLabels,
		metricName,
		formatTime: (time: number) => timeFormatter.format(time),
		formatValue,
		formatCount: (count: number) => numberFormatter.format(count),
		subject: describeSubject({
			stationLabels: [
				...new Set(chartSeries?.map(({stationId}) => stationId)),
			].map(labels.station),
			metricNames: getSeriesMetrics(chartSeries ?? []).map(metricName),
			period: formatPeriod(startDate, endDate, {
				resolution,
				dateFields,
				locale,
				t,
			}),
			locale,
			t,
		}),
	};
}
