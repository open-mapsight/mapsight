import {type ReactElement, useMemo} from "react";

import {buildLastValuesCsvExportUrl} from "@mapsight/count-aggregator-api";
import type {BucketMetric} from "@mapsight/count-aggregator-api";

import {useLastValuesQuery} from "../../api/hooks.js";
import {
	useAppConfig,
	useCountAggregatorI18n,
} from "../../context/count-aggregator-provider.js";
import {cn} from "../../lib/utils.js";
import type {
	ChartType,
	DataResolution,
	Station,
	TimeSeriesTextProps,
} from "../../types";
import {CsvDownloadLink} from "../export/csv-download-link.js";
import {Section} from "../wizard/section.js";
import {TimeSeriesChart, prepareChartValues} from "./time-series-chart.js";
import {TimeSeriesSummary} from "./time-series-summary.js";
import {TimeSeriesTable} from "./time-series-table.js";

export interface OverviewChartConfig {
	title: string;
	resolution: DataResolution;
	limit: number;
	chartType: ChartType;
	metrics?: readonly BucketMetric[];
}

function OverviewChart({
	appId,
	stationIds,
	config,
	stationsById,
	variant,
	chartClassName,
	hideTitle,
}: {
	appId: string;
	stationIds: readonly number[];
	config: OverviewChartConfig;
	stationsById: Map<number, Station> | undefined;
	variant: "card" | "plain";
	chartClassName?: string;
	hideTitle: boolean;
}): ReactElement {
	const appConfig = useAppConfig(appId);
	const {t} = useCountAggregatorI18n();
	const selectedMetrics = useMemo(
		() =>
			config.metrics ??
			appConfig.defaultChartMetrics ?? [appConfig.defaultMetric ?? "sum"],
		[
			appConfig.defaultChartMetrics,
			appConfig.defaultMetric,
			config.metrics,
		],
	);
	const lastValuesQuery = useLastValuesQuery(appId, {
		stationIds,
		resolution: config.resolution,
		limit: config.limit,
		metrics: selectedMetrics,
	});
	const data = lastValuesQuery.data;
	const isValuesLoading =
		stationIds.length > 0 &&
		lastValuesQuery.isPending &&
		data === undefined;
	const isValuesError = stationIds.length > 0 && lastValuesQuery.isError;

	const {chartSeries, completeSeries} = useMemo(
		() =>
			prepareChartValues(
				stationIds,
				data,
				selectedMetrics,
				appConfig.defaultMetric ?? "sum",
			),
		[appConfig.defaultMetric, data, selectedMetrics, stationIds],
	);

	const {startDate, endDate} = useMemo(() => {
		let min = Number.POSITIVE_INFINITY;
		let max = Number.NEGATIVE_INFINITY;

		if (chartSeries !== undefined) {
			for (const series of chartSeries) {
				for (const {date} of series.values) {
					const ts = date.getTime();
					if (ts < min) min = ts;
					if (ts > max) max = ts;
				}
			}
		}

		if (min === Number.POSITIVE_INFINITY) {
			const now = new Date();
			return {startDate: now, endDate: now};
		}

		return {startDate: new Date(min), endDate: new Date(max)};
	}, [chartSeries]);

	const csvHref = useMemo(
		() =>
			buildLastValuesCsvExportUrl(appConfig.apiBaseUrl, {
				type: appConfig.stationType,
				resolution: config.resolution,
				stationIds: [...stationIds],
				limit: config.limit,
				metrics: selectedMetrics,
			}),
		[
			appConfig.apiBaseUrl,
			appConfig.stationType,
			config.limit,
			config.resolution,
			selectedMetrics,
			stationIds,
		],
	);

	const textProps: TimeSeriesTextProps = {
		appId,
		selectedStationIds: stationIds,
		selectedMetrics,
		chartSeries: completeSeries,
		resolution: config.resolution,
		stationsById,
		dateFields: "utc",
	};

	const articleClassName =
		variant === "card"
			? "msca:min-w-0 msca:max-w-full msca:border msca:border-(--msca-color-border) msca:bg-(--msca-color-surface)"
			: "msca:min-w-0 msca:max-w-full msca:bg-transparent";
	const bodyClassName =
		variant === "card" ? "msca:min-w-0 msca:p-6" : "msca:min-w-0";

	return (
		<article className={articleClassName}>
			<div className={bodyClassName}>
				<Section
					title={config.title}
					titleClassName={hideTitle ? "msca:sr-only" : undefined}
				>
					{isValuesError && data === undefined ? (
						<div
							className={cn(
								"msca:relative msca:w-full",
								chartClassName ??
									"msca:h-[calc(100vh-400px)] msca:min-h-[300px] msca:max-h-[700px]",
							)}
						>
							<div
								className="msca:absolute msca:inset-0 msca:flex msca:items-center msca:justify-center msca:rounded-md msca:border msca:border-(--msca-color-border) msca:bg-(--msca-color-danger-surface) msca:p-6 msca:text-center msca:text-sm"
								role="alert"
							>
								{t("chart.error")}
							</div>
						</div>
					) : isValuesLoading ? (
						<div
							className={cn(
								"msca:relative msca:w-full",
								chartClassName ??
									"msca:h-[calc(100vh-400px)] msca:min-h-[300px] msca:max-h-[700px]",
							)}
						>
							<div
								className="msca:absolute msca:inset-0 msca:flex msca:items-center msca:justify-center msca:rounded-md msca:border msca:border-dashed msca:border-(--msca-color-border) msca:bg-(--msca-color-surface) msca:p-6 msca:text-center msca:text-sm msca:text-(--msca-color-muted-foreground)"
								role="status"
								aria-live="polite"
							>
								{t("chart.loading")}
							</div>
						</div>
					) : (
						<>
							{isValuesError ? (
								<p
									className="msca:mb-2 msca:bg-(--msca-color-danger-surface) msca:p-2 msca:text-sm"
									role="alert"
								>
									{t("chart.error")}
								</p>
							) : null}

							{appConfig.features?.chartSummary ===
							false ? null : (
								<TimeSeriesSummary {...textProps} />
							)}

							<TimeSeriesChart
								{...textProps}
								type={config.chartType}
								chartSeries={chartSeries}
								startDate={startDate}
								endDate={endDate}
								className={chartClassName}
								emptyMessage={t("chart.empty")}
							/>

							{appConfig.features?.chartTable === false ? null : (
								<TimeSeriesTable {...textProps} />
							)}
						</>
					)}
				</Section>

				<Section title={t("result.downloadSection")}>
					<CsvDownloadLink href={csvHref} />
				</Section>
			</div>
		</article>
	);
}

export function OverviewChartPanel({
	appId,
	stationIds,
	charts,
	stationsById,
	variant = "card",
	chartClassName,
	hideTitles = false,
}: {
	appId: string;
	stationIds: readonly number[];
	charts: readonly OverviewChartConfig[];
	stationsById: Map<number, Station> | undefined;
	variant?: "card" | "plain";
	chartClassName?: string;
	hideTitles?: boolean;
}): ReactElement {
	return (
		<div className="msca:min-w-0 msca:max-w-full msca:space-y-6">
			{charts.map((chart) => (
				<OverviewChart
					key={`${chart.resolution}-${chart.limit}-${chart.chartType}`}
					appId={appId}
					stationIds={stationIds}
					config={chart}
					stationsById={stationsById}
					variant={variant}
					chartClassName={chartClassName}
					hideTitle={hideTitles}
				/>
			))}
		</div>
	);
}
