import {type ReactElement, useMemo, useRef} from "react";

import {airQualityIndexBandColor} from "@mapsight/count-aggregator-api";
import {
	Area,
	AreaChart,
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";

import {
	KeyboardAnnouncer,
	KeyboardAnnouncerRegion,
} from "../../components/charts/keyboard-announcer.js";
import {
	Y_AXIS_UNIT_LABEL_TOP_MARGIN,
	createYAxisUnitLabel,
} from "../../lib/chart-axis-label.js";
import {describeSubject, formatPeriod} from "../../lib/chart-text.js";
import {
	type CountAggregatorTranslate,
	resolveCountAggregatorLocale,
} from "../../lib/i18n.js";
import {getDocumentLocale} from "../../lib/utils.js";
import {
	formatMetricAxisTime,
	formatMetricAxisValueFromConfig,
	formatMetricTooltipTime,
	formatMetricTooltipValue,
} from "../lib/format-metric-values.js";
import type {MetricSeriesPoint, MetricWidgetConfig} from "../types.js";
import AirQualityIndexBadge from "./air-quality-index-badge.js";
import WindDirectionDisplay from "./wind-direction-display.js";

const METRIC_CHART_HEIGHT = 140;
const CHART_TICK_FONT_SIZE = 10;
const CHART_TICK_COLOR = "#6b7280";
const CHART_GRID_COLOR = "#e5e7eb";
const CHART_STROKE_COLOR = "#4b5563";
const CHART_FILL_COLOR = "#d1d5db";

const chartTickStyle = {
	fontSize: CHART_TICK_FONT_SIZE,
	fill: CHART_TICK_COLOR,
};

type Props = {
	points: MetricSeriesPoint[];
	config: MetricWidgetConfig;
	/** Name of the measurement, as shown above the chart. */
	label: string;
	t: CountAggregatorTranslate;
};

type ChartPoint = {index: number; timestamp: number; value: number};

type TooltipPayloadItem = {
	value?: number;
	payload?: {
		timestamp?: number;
	};
};

function MetricChartTooltip({
	active,
	payload,
	config,
}: {
	active?: boolean;
	payload?: TooltipPayloadItem[];
	config: MetricWidgetConfig;
}): ReactElement | null {
	if (!active || payload === undefined || payload.length === 0) {
		return null;
	}

	const value = payload[0]?.value;
	const timestamp = payload[0]?.payload?.timestamp;

	if (value === undefined) {
		return null;
	}

	return (
		<div className="ms3-smart-city-metric__tooltip">
			{timestamp !== undefined ? (
				<div className="ms3-smart-city-metric__tooltip-time">
					{formatMetricTooltipTime(
						new Date(timestamp),
						config.resolution,
					)}
				</div>
			) : null}
			<div className="ms3-smart-city-metric__tooltip-value">
				{formatMetricTooltipValue(value, config)}
			</div>
		</div>
	);
}

export default function TimeSeriesMetricChart({
	points,
	config,
	label,
	t,
}: Props) {
	const chartData = useMemo(
		() =>
			points.map(({date, value}, index) => ({
				index,
				timestamp: date.getTime(),
				value,
			})),
		[points],
	);
	const timestamps = useMemo(
		() => chartData.map((point) => point.timestamp),
		[chartData],
	);
	const announcerRegionRef = useRef<HTMLDivElement>(null);
	const firstPoint = points[0];
	const latestPoint = points.at(-1);
	const locale = resolveCountAggregatorLocale(getDocumentLocale());

	if (firstPoint === undefined || latestPoint === undefined) {
		return (
			<div className="ms3-smart-city-metric__empty">
				{t("metrics.emptySeries")}
			</div>
		);
	}

	const latestValue = latestPoint.value;

	if (config.variant === "windDirection") {
		return <WindDirectionDisplay degrees={latestValue} locale={locale} />;
	}

	const bandColor =
		config.variant === "airQualityIndex"
			? airQualityIndexBandColor(latestValue)
			: undefined;
	const strokeColor = bandColor ?? CHART_STROKE_COLOR;
	const fillColor = bandColor ?? CHART_FILL_COLOR;
	const ChartComponent = config.chartType === "line" ? LineChart : AreaChart;
	const showUnitAxis =
		Boolean(config.unit) && config.variant !== "airQualityIndex";
	const subject = describeSubject({
		stationLabels: [label],
		period: formatPeriod(firstPoint.date, latestPoint.date, {
			resolution: config.resolution,
			dateFields: "utc",
			locale: getDocumentLocale(),
			t,
		}),
		locale: getDocumentLocale(),
		t,
	});

	return (
		<div className="ms3-smart-city-metric__chart-stack">
			{config.variant === "airQualityIndex" ? (
				<AirQualityIndexBadge value={latestValue} locale={locale} />
			) : null}
			<div className="ms3-smart-city-metric__chart">
				<ResponsiveContainer width="100%" height={METRIC_CHART_HEIGHT}>
					<ChartComponent
						data={chartData}
						aria-label={t("chart.name", {subject})}
						desc={t("chart.keyboardHint")}
						margin={{
							top: showUnitAxis
								? Y_AXIS_UNIT_LABEL_TOP_MARGIN
								: 6,
							right: 6,
							left: 0,
							bottom: 0,
						}}
					>
						<CartesianGrid
							stroke={CHART_GRID_COLOR}
							strokeDasharray="3 3"
							vertical={false}
						/>
						<XAxis
							dataKey="timestamp"
							type="number"
							scale="time"
							domain={["dataMin", "dataMax"]}
							tickFormatter={(value: number) =>
								formatMetricAxisTime(
									new Date(value),
									config.resolution,
									timestamps,
								)
							}
							tick={chartTickStyle}
							tickLine={false}
							axisLine={false}
							minTickGap={20}
							height={24}
						/>
						<YAxis
							tick={chartTickStyle}
							tickLine={false}
							axisLine={false}
							width={34}
							domain={
								config.variant === "airQualityIndex"
									? [1, 5]
									: ["auto", "auto"]
							}
							tickFormatter={(value: number) =>
								config.variant === "airQualityIndex"
									? String(Math.round(value))
									: formatMetricAxisValueFromConfig(
											value,
											config,
										)
							}
							label={
								showUnitAxis && config.unit
									? createYAxisUnitLabel(config.unit, {
											fill: CHART_TICK_COLOR,
											fontSize: CHART_TICK_FONT_SIZE,
										})
									: undefined
							}
						/>
						<Tooltip
							content={<MetricChartTooltip config={config} />}
							cursor={{
								stroke: CHART_TICK_COLOR,
								strokeDasharray: "3 3",
								strokeWidth: 1,
							}}
							isAnimationActive={false}
							wrapperStyle={{outline: "none", zIndex: 2}}
						/>
						{config.chartType === "line" ? (
							<Line
								type="monotone"
								dataKey="value"
								stroke={strokeColor}
								strokeWidth={1.5}
								dot={false}
								isAnimationActive={false}
							/>
						) : (
							<Area
								type="monotone"
								dataKey="value"
								stroke={strokeColor}
								fill={fillColor}
								fillOpacity={0.35}
								strokeWidth={1.5}
								dot={false}
								isAnimationActive={false}
							/>
						)}
						<KeyboardAnnouncer<ChartPoint>
							regionRef={announcerRegionRef}
							getId={({index}) => index}
							describe={({timestamp, value}) =>
								`${formatMetricTooltipTime(
									new Date(timestamp),
									config.resolution,
								)}: ${formatMetricTooltipValue(value, config)}`
							}
						/>
					</ChartComponent>
				</ResponsiveContainer>
				<KeyboardAnnouncerRegion ref={announcerRegionRef} />
			</div>
		</div>
	);
}
