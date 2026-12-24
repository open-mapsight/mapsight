import {type ReactElement, useMemo, useRef} from "react";

import type {BucketMetric} from "@mapsight/count-aggregator-api";
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";

import {useAppConfig} from "../../context/count-aggregator-provider.js";
import {
	chartSeriesKey,
	normalizeSelectedMetrics,
} from "../../lib/bucket-metrics.js";
import {
	Y_AXIS_UNIT_LABEL_TOP_MARGIN,
	createYAxisUnitLabel,
} from "../../lib/chart-axis-label.js";
import {type ChartDataRow, mergeSeriesData} from "../../lib/chart-data.js";
import {getColorForStationIndex} from "../../lib/colors.js";
import {formatChartAxisDate} from "../../lib/dates.js";
import {
	formatMetricAxisValue,
	metricValueFormatFromAppConfig,
} from "../../lib/format-metric-value.js";
import {cn, isDefined} from "../../lib/utils.js";
import type {
	AggregatedValuesData,
	ChartSeries,
	TimeSeriesChartProps,
} from "../../types";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltipContent,
} from "../ui/chart.js";
import {
	KeyboardAnnouncer,
	KeyboardAnnouncerRegion,
} from "./keyboard-announcer.js";
import {useSeriesText} from "./use-series-text.js";

const DATA_LIMIT = 5_000;

function getFallbackResolutionMs(resolution: string): number {
	switch (resolution) {
		case "5min":
			return 5 * 60 * 1000;
		case "15min":
			return 15 * 60 * 1000;
		case "hourly":
			return 60 * 60 * 1000;
		case "daily":
			return 24 * 60 * 60 * 1000;
		case "weekly":
			return 7 * 24 * 60 * 60 * 1000;
		case "monthly":
			return 30 * 24 * 60 * 60 * 1000;
		case "yearly":
			return 365 * 24 * 60 * 60 * 1000;
		default:
			return 24 * 60 * 60 * 1000;
	}
}

function getColumnDomainPadding(
	chartData: ChartDataRow[],
	resolution: string,
): number {
	const timestamps = chartData
		.map((entry) => entry.date)
		.filter((value): value is number => typeof value === "number")
		.sort((a, b) => a - b);

	const deltas = timestamps
		.slice(1)
		.map((timestamp, index) => timestamp - timestamps[index]!)
		.filter((delta) => delta > 0);

	const bucketMs =
		deltas.length === 0
			? getFallbackResolutionMs(resolution)
			: Math.min(...deltas);

	return bucketMs / 2;
}

function limitChartSeries(series: readonly ChartSeries[]): {
	tooMuchData: boolean;
	limitedSeries: ChartSeries[];
} {
	const perSeriesDataLimit = Math.max(
		1,
		Math.floor(DATA_LIMIT / Math.max(series.length, 1)),
	);

	let tooMuchData = false;
	const limitedSeries = series.map((entry) => {
		if (entry.values.length > perSeriesDataLimit) {
			tooMuchData = true;
			return {
				...entry,
				values: entry.values.slice(0, perSeriesDataLimit),
				completeValues: entry.values,
			};
		}

		return entry;
	});

	return {tooMuchData, limitedSeries};
}

/** Measurement that the chart does not draw because its series was cut off before. */
function getCutOffValue(
	{values, completeValues}: ChartSeries,
	time: number,
): number | null {
	const value = completeValues?.findLast(
		({date}, index) => index >= values.length && date.getTime() === time,
	)?.value;

	return Number.isFinite(value) ? value! : null;
}

export function TimeSeriesChart({
	type,
	appId,
	selectedStationIds,
	selectedMetrics,
	chartSeries,
	resolution,
	startDate,
	endDate,
	stationsById,
	breakAtGaps = true,
	dateFields = "local",
	rawValues,
	className = "msca:h-[calc(100vh-400px)] msca:min-h-[300px] msca:max-h-[700px]",
	emptyMessage = "No measurements are available for the current selection.",
}: TimeSeriesChartProps): ReactElement {
	const appConfig = useAppConfig(appId);
	const {t, locale, labels, metricName, subject, formatTime, formatValue} =
		useSeriesText({
			appId,
			selectedStationIds,
			selectedMetrics,
			chartSeries,
			resolution,
			startDate,
			endDate,
			stationsById,
			dateFields,
			rawValues,
		});
	const announcerRegionRef = useRef<HTMLDivElement>(null);
	const valueFormat = metricValueFormatFromAppConfig(appConfig);
	const formatAxisValue = useMemo(
		() => (value: number) =>
			formatMetricAxisValue(value, valueFormat, locale),
		[locale, valueFormat],
	);

	const compactTooltip =
		appConfig.comparisonTooltip === "compact" &&
		(chartSeries?.length ?? 0) > 1;
	const chartData = useMemo(
		() =>
			mergeSeriesData(
				chartSeries ?? [],
				breakAtGaps ? resolution : undefined,
			),
		[breakAtGaps, chartSeries, resolution],
	);

	const chartConfig: ChartConfig = {};
	const shortLabels = [
		...new Set(chartSeries?.map(({stationId}) => stationId)),
	].map((id) => stationsById?.get(id)?.originId.trim());

	for (const entry of chartSeries ?? []) {
		const originId = stationsById?.get(entry.stationId)?.originId.trim();
		const shortLabel =
			originId &&
			originId.length <= 20 &&
			!originId.startsWith("#") &&
			shortLabels.filter((label) => label === originId).length === 1
				? originId
				: `#${entry.stationId}`;
		chartConfig[entry.key] = {
			tooltipLabel: `${shortLabel} · ${metricName(entry.metric)}`,
			label: labels.series(entry),
			color: getColorForStationIndex(
				selectedStationIds.indexOf(entry.stationId),
			),
		};
	}

	const describePoint = (row: ChartDataRow): string => {
		const time = formatTime(row.date);
		const values = (chartSeries ?? []).map((entry) => ({
			label: labels.series(entry),
			value: row[entry.key] ?? getCutOffValue(entry, row.date),
		}));

		if (values.every(({value}) => value === null)) {
			return `${time}. ${t("chart.noValue")}`;
		}

		return `${time}. ${values
			.map(
				({label, value}) =>
					`${label}: ${value === null ? t("chart.noValue") : formatValue(value)}`,
			)
			.join("; ")}`;
	};

	const xDomain = useMemo(() => {
		const start = startDate.getTime();
		const end = endDate.getTime();
		if (type !== "column" || chartData.length === 0) {
			return [start, end] as [number, number];
		}

		const padding = getColumnDomainPadding(chartData, resolution);
		return [start - padding, end + padding] as [number, number];
	}, [chartData, endDate, resolution, startDate, type]);

	const commonAxisProps = {
		domain: xDomain,
		tickFormatter: (value: number) =>
			formatChartAxisDate(value, resolution, {
				range: {startDate, endDate},
				dateFields,
				locale,
			}),
		type: "number" as const,
		scale: "time" as const,
		dataKey: "date",
	};

	const seriesElements = (chartSeries ?? []).map((entry) => {
		const color = getColorForStationIndex(
			selectedStationIds.indexOf(entry.stationId),
		);

		if (type === "column") {
			return (
				<Bar
					key={entry.key}
					dataKey={entry.key}
					fill={color}
					isAnimationActive={false}
					maxBarSize={18}
				/>
			);
		}

		if (type === "area") {
			return (
				<Area
					key={entry.key}
					type="monotone"
					dataKey={entry.key}
					stroke={color}
					fill={color}
					fillOpacity={0.2}
					strokeWidth={2}
					isAnimationActive={false}
					connectNulls={false}
					dot={false}
				/>
			);
		}

		return (
			<Line
				key={entry.key}
				type="monotone"
				dataKey={entry.key}
				stroke={color}
				strokeWidth={2}
				isAnimationActive={false}
				connectNulls={false}
				dot={false}
			/>
		);
	});

	const ChartComponent =
		type === "column" ? BarChart : type === "area" ? AreaChart : LineChart;

	if (chartSeries !== undefined && chartData.length === 0) {
		return (
			<div className={cn("msca:relative msca:w-full", className)}>
				<div
					className="msca:absolute msca:inset-0 msca:flex msca:items-center msca:justify-center msca:rounded-md msca:border msca:border-dashed msca:border-(--msca-color-border) msca:bg-(--msca-color-surface) msca:p-6 msca:text-center msca:text-sm msca:text-(--msca-color-muted-foreground)"
					role="status"
				>
					{emptyMessage}
				</div>
			</div>
		);
	}

	return (
		<div className={cn("msca:relative msca:w-full", className)}>
			<ChartContainer
				config={chartConfig}
				className="msca:absolute msca:inset-0 msca:h-full msca:w-full"
			>
				<ResponsiveContainer width="100%" height="100%">
					<ChartComponent
						data={chartData}
						aria-label={t("chart.name", {subject})}
						desc={t("chart.keyboardHint")}
						margin={{
							top: valueFormat.unit
								? Y_AXIS_UNIT_LABEL_TOP_MARGIN
								: 8,
							right: 12,
							left: 8,
							bottom: 0,
						}}
						barCategoryGap="24%"
						barGap={1}
					>
						<CartesianGrid vertical={false} strokeDasharray="3 3" />
						<XAxis
							{...commonAxisProps}
							tickLine={false}
							axisLine={false}
							minTickGap={32}
						/>
						<YAxis
							tickLine={false}
							axisLine={false}
							allowDecimals={valueFormat.displayPrecision > 0}
							width={56}
							tickFormatter={formatAxisValue}
							label={
								valueFormat.unit
									? createYAxisUnitLabel(valueFormat.unit, {
											fill: "var(--msca-color-muted-foreground)",
										})
									: undefined
							}
						/>
						<Tooltip
							content={
								<ChartTooltipContent
									compact={compactTooltip}
									labelFormatter={formatTime}
									valueFormatter={formatValue}
								/>
							}
						/>
						{seriesElements}
						<KeyboardAnnouncer
							regionRef={announcerRegionRef}
							getId={({date}: ChartDataRow) => date}
							describe={describePoint}
						/>
					</ChartComponent>
				</ResponsiveContainer>
				<KeyboardAnnouncerRegion ref={announcerRegionRef} />
			</ChartContainer>
		</div>
	);
}

export function prepareChartValues(
	selectedStationIds: readonly number[],
	data: AggregatedValuesData | undefined,
	selectedMetrics: readonly BucketMetric[] | undefined,
	fallbackMetric: BucketMetric,
): {
	tooMuchData: boolean;
	/** Series to draw, limited to `DATA_LIMIT` points in total. */
	chartSeries: ChartSeries[] | undefined;
	/** The same series with all points, for totals, tables and other text. */
	completeSeries?: ChartSeries[] | undefined;
} {
	const empty = {
		tooMuchData: false,
		chartSeries: undefined,
		completeSeries: undefined,
	};

	if (data === undefined || selectedStationIds.length === 0) {
		return empty;
	}

	const metrics = normalizeSelectedMetrics(selectedMetrics, fallbackMetric);
	const stations = selectedStationIds
		.map((stationId) => data.stationsById.get(stationId))
		.filter(isDefined);

	if (stations.length === 0) {
		return empty;
	}

	const chartSeries: ChartSeries[] = [];

	for (const station of stations) {
		for (const metric of metrics) {
			const values =
				station.valuesByMetric[metric] ??
				(metric === metrics[0] ? station.values : []);

			if (values.length === 0) {
				continue;
			}

			chartSeries.push({
				key: chartSeriesKey(station.stationId, metric),
				stationId: station.stationId,
				metric,
				values,
			});
		}
	}

	const {tooMuchData, limitedSeries} = limitChartSeries(chartSeries);

	return {
		tooMuchData,
		chartSeries: limitedSeries,
		completeSeries: chartSeries,
	};
}

export {DATA_LIMIT};
