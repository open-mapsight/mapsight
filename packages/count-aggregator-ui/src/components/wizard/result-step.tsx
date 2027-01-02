import {Fragment, type ReactElement, useMemo} from "react";

import {
	buildCsvExportUrl,
	buildRawValuesCsvExportUrl,
} from "@mapsight/count-aggregator-api";
import type {BucketMetric} from "@mapsight/count-aggregator-api";

import {
	useAppConfig,
	useCountAggregatorI18n,
} from "../../context/count-aggregator-provider.js";
import {normalizeSelectedMetrics} from "../../lib/bucket-metrics.js";
import {getColorForStationIndex} from "../../lib/colors.js";
import {dateToYmd, localToUtcFields} from "../../lib/dates.js";
import {getValuesModeLabels} from "../../lib/i18n.js";
import {RAW_VALUES_RANGE_QUERY} from "../../lib/raw-values.js";
import {resolveStationLabelParts} from "../../lib/stations.js";
import {isDefined} from "../../lib/utils.js";
import {
	type AggregatedValuesData,
	type ChartType,
	type DataResolution,
	type Station,
	type TimeSeriesTextProps,
	type ValuesMode,
} from "../../types";
import {
	TimeSeriesChart,
	prepareChartValues,
} from "../charts/time-series-chart.js";
import {TimeSeriesSummary} from "../charts/time-series-summary.js";
import {TimeSeriesTable} from "../charts/time-series-table.js";
import {CsvDownloadLink} from "../export/csv-download-link.js";
import {ChartTypeSelect} from "./chart-type-select.js";
import {Section} from "./section.js";
import {StationLabel} from "./station-label.js";
import {WizardButton} from "./wizard-button.js";

export function ResultStep({
	appId,
	selectedStationIds,
	startDate,
	endDate,
	data,
	isLoading = false,
	isError = false,
	stationsById,
	chartType = "line",
	resolution = "daily",
	valuesMode,
	showExport = false,
	showChartTypeSelect = false,
	onChartTypeChange,
	onEditSelection,
	selectedMetrics = [],
}: {
	appId: string;
	selectedStationIds: readonly number[];
	startDate: Date;
	endDate: Date;
	data: AggregatedValuesData | undefined;
	isLoading?: boolean;
	isError?: boolean;
	stationsById: Map<number, Station> | undefined;
	chartType?: ChartType;
	resolution?: DataResolution;
	valuesMode?: ValuesMode;
	selectedMetrics?: readonly BucketMetric[];
	showExport?: boolean;
	showChartTypeSelect?: boolean;
	onChartTypeChange?: (chartType: ChartType) => void;
	onEditSelection?: () => void;
}): ReactElement {
	const appConfig = useAppConfig(appId);
	const {t} = useCountAggregatorI18n();
	const metrics = normalizeSelectedMetrics(
		selectedMetrics,
		appConfig.defaultMetric ?? "sum",
	);
	const errorMessages: string[] = [];

	if (selectedStationIds.length === 0) {
		errorMessages.push(t("result.noStations"));
	}

	if (startDate > endDate) {
		errorMessages.push(t("result.invalidDateRange"));
	}

	const isValid = errorMessages.length === 0;

	const stationTags = useMemo(() => {
		if (stationsById === undefined) {
			return [];
		}

		const labels = resolveStationLabelParts(stationsById.values());

		return selectedStationIds
			.map((stationId, index) => {
				const station = stationsById.get(stationId);
				const color = getColorForStationIndex(index);

				return (
					<li key={stationId}>
						<div className="msca:flex msca:grow msca:flex-row msca:items-center msca:gap-2 msca:px-2 msca:py-1 msca:text-left">
							<StationLabel
								station={station}
								label={labels.get(stationId)}
								color={color}
							/>
						</div>
					</li>
				);
			})
			.filter(isDefined);
	}, [selectedStationIds, stationsById]);

	const {tooMuchData, chartSeries, completeSeries} = useMemo(
		() =>
			prepareChartValues(
				selectedStationIds,
				data,
				metrics,
				appConfig.defaultMetric ?? "sum",
			),
		[appConfig.defaultMetric, data, metrics, selectedStationIds],
	);

	const chartStartDate = useMemo(
		() => localToUtcFields(startDate),
		[startDate],
	);
	const chartEndDate = useMemo(() => localToUtcFields(endDate), [endDate]);

	const mode = valuesMode ?? resolution;
	const isRaw = mode === "raw";
	const chartResolution = isRaw ? "5min" : resolution;
	// Text covers the whole selection, also when the chart is cut off at its data limit.
	const textProps = {
		appId,
		selectedStationIds,
		selectedMetrics: metrics,
		chartSeries: completeSeries,
		resolution: chartResolution,
		startDate: chartStartDate,
		endDate: chartEndDate,
		stationsById,
		dateFields: "utc",
		rawValues: isRaw,
	} satisfies TimeSeriesTextProps;
	const resolutionLabel =
		appConfig.resolutionLabels?.[mode] ?? getValuesModeLabels(t)[mode];

	const csvDownloadHref = useMemo(() => {
		if (!isValid) {
			return "";
		}

		if (isRaw) {
			return buildRawValuesCsvExportUrl(appConfig.apiBaseUrl, {
				type: appConfig.stationType,
				from: dateToYmd(startDate),
				to: dateToYmd(endDate),
				stationIds: [...selectedStationIds],
				...RAW_VALUES_RANGE_QUERY,
			});
		}

		return buildCsvExportUrl(appConfig.apiBaseUrl, {
			type: appConfig.stationType,
			from: dateToYmd(startDate),
			to: dateToYmd(endDate),
			resolution,
			stationIds: [...selectedStationIds],
			metrics,
		});
	}, [
		appConfig.apiBaseUrl,
		appConfig.stationType,
		endDate,
		isRaw,
		isValid,
		metrics,
		resolution,
		selectedStationIds,
		startDate,
	]);

	return (
		<div>
			<Section title={t("result.chartSection")}>
				{!isValid ? (
					<div
						className="msca:bg-(--msca-color-danger-surface) msca:p-2"
						role="alert"
					>
						<p>
							{errorMessages.map((errorMessage) => (
								<Fragment key={errorMessage}>
									{errorMessage}
									<br />
								</Fragment>
							))}
						</p>
						{onEditSelection !== undefined ? (
							<WizardButton
								type="button"
								className="msca:mt-2"
								onClick={onEditSelection}
							>
								{t("result.toSelection")}
							</WizardButton>
						) : null}
					</div>
				) : isError && data === undefined ? (
					<div className="msca:relative msca:h-[calc(100vh-400px)] msca:min-h-[300px] msca:max-h-[700px] msca:w-full">
						<div
							className="msca:absolute msca:inset-0 msca:flex msca:items-center msca:justify-center msca:rounded-md msca:border msca:border-(--msca-color-border) msca:bg-(--msca-color-danger-surface) msca:p-6 msca:text-center msca:text-sm"
							role="alert"
						>
							{t("chart.error")}
						</div>
					</div>
				) : isLoading && data === undefined ? (
					<div className="msca:relative msca:h-[calc(100vh-400px)] msca:min-h-[300px] msca:max-h-[700px] msca:w-full">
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
						{isError ? (
							<p
								className="msca:bg-(--msca-color-danger-surface) msca:p-2 msca:text-sm"
								role="alert"
							>
								{t("chart.error")}
							</p>
						) : null}

						{tooMuchData ? (
							<p className="msca:bg-(--msca-color-danger-surface) msca:p-2">
								{t("result.tooMuchData")}
								{showExport
									? ` ${t("result.tooMuchDataWithExport")}`
									: null}
							</p>
						) : null}

						{appConfig.features?.chartSummary === false ? null : (
							<TimeSeriesSummary {...textProps} />
						)}

						<TimeSeriesChart
							{...textProps}
							type={chartType}
							chartSeries={chartSeries}
							breakAtGaps={!isRaw}
							emptyMessage={t("chart.empty")}
						/>

						{appConfig.features?.chartTable === false ? null : (
							<TimeSeriesTable {...textProps} />
						)}

						{showChartTypeSelect &&
						onChartTypeChange !== undefined ? (
							<ChartTypeSelect
								chartType={chartType}
								onChange={onChartTypeChange}
							/>
						) : null}
					</>
				)}
			</Section>

			{showExport ? (
				<Section title={t("result.downloadSection")}>
					<CsvDownloadLink
						href={csvDownloadHref}
						disabled={!isValid}
					/>
				</Section>
			) : null}

			{onEditSelection !== undefined ? (
				<Section title={t("result.selectionSection")}>
					{isValid ? (
						<>
							<p>
								<strong>{t("result.selectedStations")} </strong>
							</p>
							<ul className="msca:mb-2">{stationTags}</ul>
							<p>
								<strong>{t("result.interval")} </strong>
								{resolutionLabel}
								<br />
								<strong>{t("result.dateRange")} </strong>
								{`${dateToYmd(startDate)} - ${dateToYmd(endDate)}`}
							</p>
						</>
					) : null}
					<WizardButton
						type="button"
						className="msca:mt-2"
						onClick={onEditSelection}
					>
						{t("result.changeSelection")}
					</WizardButton>
				</Section>
			) : null}

			{!onEditSelection ? (
				<Section title={t("result.legendSection")}>
					{stationTags.length === 0 ? (
						<p className="msca:text-sm">
							{t("result.emptyLegend")}
						</p>
					) : (
						<ul>{stationTags}</ul>
					)}
				</Section>
			) : null}
		</div>
	);
}
