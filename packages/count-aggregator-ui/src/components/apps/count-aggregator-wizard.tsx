import {type FormEvent, type ReactElement, useCallback, useState} from "react";

import {
	useAggregatedValuesQuery,
	useRawValuesQuery,
	useStationsQuery,
} from "../../api/hooks.js";
import {applyPresetDateRanges} from "../../config/platform.js";
import {
	useAppConfig,
	useCountAggregatorI18n,
} from "../../context/count-aggregator-provider.js";
import {
	dateToYmd,
	getFirstDayOfMonth,
	getLastDayOfMonth,
} from "../../lib/dates.js";
import {isFeatureEnabled} from "../../lib/features.js";
import {RAW_VALUES_RANGE_QUERY} from "../../lib/raw-values.js";
import type {
	BucketMetric,
	ChartType,
	PresetData,
	Station,
	ValuesMode,
} from "../../types";
import {Events} from "../wizard/events.js";
import {MetricSelect} from "../wizard/metric-select.js";
import {PresetSelect} from "../wizard/preset-select.js";
import {ResolutionSelect} from "../wizard/resolution-select.js";
import {ResultStep} from "../wizard/result-step.js";
import {Section} from "../wizard/section.js";
import {StationSelect} from "../wizard/station-select.js";
import {SteppedWizardShell} from "../wizard/stepped-wizard-shell.js";
import {
	CalendarLinks,
	TimeRangeSelection,
} from "../wizard/time-range-selection.js";
import {WizardButton, WizardPrimaryButton} from "../wizard/wizard-button.js";

function SelectionPanel({
	appId,
	stationType,
	stationsById,
	isStationsLoading,
	isStationsError,
	onRetryStations,
	selectedStationIds,
	onSelectedStationIdsChange,
	startDate,
	endDate,
	onStartDateChange,
	onEndDateChange,
	resolution,
	onResolutionChange,
	onPresetChange,
	showPresets,
	showResolutionSelect,
	showBulkActions,
	showMetricSelect,
	availableMetrics,
	selectedMetrics,
	onSelectedMetricsChange,
	resolutions,
	resolutionLabels,
}: {
	appId: string;
	stationType: string;
	stationsById: Map<number, Station> | undefined;
	isStationsLoading: boolean;
	isStationsError: boolean;
	onRetryStations: () => void;
	selectedStationIds: readonly number[];
	onSelectedStationIdsChange: (ids: readonly number[]) => void;
	startDate: Date;
	endDate: Date;
	onStartDateChange: (date: Date) => void;
	onEndDateChange: (date: Date) => void;
	resolution: ValuesMode;
	onResolutionChange: (resolution: ValuesMode) => void;
	onPresetChange: (preset: PresetData | null) => void;
	showPresets: boolean;
	showResolutionSelect: boolean;
	showBulkActions?: boolean;
	showMetricSelect: boolean;
	availableMetrics: readonly BucketMetric[];
	selectedMetrics: readonly BucketMetric[];
	onSelectedMetricsChange: (metrics: readonly BucketMetric[]) => void;
	resolutions: readonly ValuesMode[];
	resolutionLabels?: Partial<Record<ValuesMode, string>>;
}): ReactElement {
	const {t} = useCountAggregatorI18n();
	const handleSelectAll = useCallback(() => {
		if (stationsById === undefined) {
			return;
		}

		onSelectedStationIdsChange(Array.from(stationsById.keys()));
	}, [onSelectedStationIdsChange, stationsById]);

	const handleResetStations = useCallback(() => {
		onSelectedStationIdsChange([]);
	}, [onSelectedStationIdsChange]);

	return (
		<>
			<Section
				title={t(
					stationType === "bicycleSensorTotal"
						? "station.sectionBicycle"
						: "station.section",
				)}
			>
				<div className="msca:flex msca:flex-row msca:gap-4">
					<StationSelect
						className="msca:grow"
						stationsById={stationsById}
						stationIds={selectedStationIds}
						onChange={onSelectedStationIdsChange}
						isMulti={true}
						isLoading={isStationsLoading}
						showDescriptionInSelection={false}
						placeholder={t(
							stationType === "bicycleSensorTotal"
								? "station.placeholderBicycle"
								: "station.placeholder",
						)}
						styleOverrides={{
							control: {
								width: "100%",
								maxWidth: "none",
							},
						}}
						closeMenuOnSelect={false}
					/>
					{showPresets ? (
						<PresetSelect
							appId={appId}
							allowAdd={false}
							onSet={onPresetChange}
						/>
					) : null}
				</div>
				{isStationsError ? (
					<div
						className="msca:mt-2 msca:flex msca:flex-wrap msca:items-center msca:justify-between msca:gap-2 msca:bg-(--msca-color-danger-surface) msca:p-2 msca:text-sm"
						role="alert"
					>
						<span>{t("station.error")}</span>
						<WizardButton type="button" onClick={onRetryStations}>
							{t("action.retry")}
						</WizardButton>
					</div>
				) : isStationsLoading ? (
					<p
						className="msca:mt-2 msca:text-sm msca:text-(--msca-color-muted-foreground)"
						role="status"
						aria-live="polite"
					>
						{t("station.loading")}
					</p>
				) : null}
				{showBulkActions ? (
					<div className="msca:mt-2 msca:flex msca:flex-wrap msca:gap-2">
						<WizardButton type="button" onClick={handleSelectAll}>
							{t("station.addAll")}
						</WizardButton>
						<WizardButton
							type="button"
							onClick={handleResetStations}
						>
							{t("station.reset")}
						</WizardButton>
					</div>
				) : null}
			</Section>

			{showResolutionSelect ? (
				<ResolutionSelect
					resolution={resolution}
					resolutions={resolutions}
					resolutionLabels={resolutionLabels}
					onChange={onResolutionChange}
				/>
			) : null}

			{showMetricSelect ? (
				<MetricSelect
					selectedMetrics={selectedMetrics}
					availableMetrics={availableMetrics}
					onChange={onSelectedMetricsChange}
				/>
			) : null}

			<Section title={t("dateRange.section")}>
				<TimeRangeSelection
					startDate={startDate}
					setStartDate={onStartDateChange}
					endDate={endDate}
					setEndDate={onEndDateChange}
				/>
			</Section>
		</>
	);
}

function CountAggregatorWizardContent({
	appId,
	initialSelectedStationIds = [],
}: {
	appId: string;
	initialSelectedStationIds?: readonly number[];
}): ReactElement {
	const appConfig = useAppConfig(appId);
	const {t} = useCountAggregatorI18n();
	const isStepped = appConfig.uiVariant === "stepped";
	const showPresets = isFeatureEnabled(appConfig, "presets");
	const showEvents = isFeatureEnabled(appConfig, "events");
	const showRawValues = isFeatureEnabled(appConfig, "rawValues");
	const showResolutionSelect =
		isFeatureEnabled(appConfig, "resolutionSelect") || showRawValues;
	const showExport = isFeatureEnabled(appConfig, "export");
	const showChartTypeSelect = isFeatureEnabled(appConfig, "chartTypeSelect");
	const aggregatedResolutions = appConfig.resolutions ?? (["daily"] as const);
	const resolutions: readonly ValuesMode[] = showRawValues
		? [...aggregatedResolutions, "raw"]
		: aggregatedResolutions;
	const availableMetrics = appConfig.availableMetrics ?? [
		appConfig.defaultMetric ?? "sum",
	];
	const defaultChartMetrics = appConfig.defaultChartMetrics ?? [
		appConfig.defaultMetric ?? "sum",
	];

	const [step, setStep] = useState<0 | 1>(0);
	const [selectedStationIds, setSelectedStationIds] = useState<
		readonly number[]
	>(initialSelectedStationIds);
	const [startDate, setStartDate] = useState(getFirstDayOfMonth);
	const [endDate, setEndDate] = useState(getLastDayOfMonth);
	const [resolution, setResolution] = useState<ValuesMode>(
		appConfig.defaultResolution ?? "daily",
	);
	const [chartType, setChartType] = useState<ChartType>(
		appConfig.defaultChartType ?? "line",
	);
	const [selectedMetrics, setSelectedMetrics] =
		useState<readonly BucketMetric[]>(defaultChartMetrics);

	const isRaw = resolution === "raw";
	const showMetricSelect =
		isFeatureEnabled(appConfig, "metricSelect") && !isRaw;
	const stationsQuery = useStationsQuery(appId);
	const stationsById = stationsQuery.data;
	const isDateRangeValid = startDate <= endDate;
	const valuesEnabled = (!isStepped || step === 1) && isDateRangeValid;
	const aggregatedQuery = useAggregatedValuesQuery(
		appId,
		{
			stationIds: selectedStationIds,
			startDate,
			endDate,
			resolution: isRaw
				? (appConfig.defaultResolution ?? "daily")
				: resolution,
			metrics: selectedMetrics,
		},
		{enabled: valuesEnabled && !isRaw},
	);
	const rawQuery = useRawValuesQuery(
		appId,
		{
			stationIds: selectedStationIds,
			from: dateToYmd(startDate),
			to: dateToYmd(endDate),
			...RAW_VALUES_RANGE_QUERY,
		},
		{enabled: valuesEnabled && isRaw},
	);
	const activeQuery = isRaw ? rawQuery : aggregatedQuery;
	const data = activeQuery.data;
	const isValuesLoading =
		valuesEnabled &&
		selectedStationIds.length > 0 &&
		activeQuery.isPending &&
		data === undefined;
	const isValuesError =
		valuesEnabled && selectedStationIds.length > 0 && activeQuery.isError;
	const refetchStations = stationsQuery.refetch;
	const handleRetryStations = useCallback(() => {
		void refetchStations();
	}, [refetchStations]);

	const handlePresetChange = useCallback((preset: PresetData | null) => {
		if (preset === null) {
			return;
		}

		setSelectedStationIds([
			preset.mainStationId,
			...preset.additionalStationRefs.map(({id}) => id),
		]);

		const {startDate: presetStartDate, endDate: presetEndDate} =
			applyPresetDateRanges(preset.additionalDateRanges);

		if (presetStartDate) {
			setStartDate(presetStartDate);
		}

		if (presetEndDate) {
			setEndDate(presetEndDate);
		}
	}, []);

	const handleSteppedSubmit = useCallback((event: FormEvent) => {
		event.preventDefault();
		setStep(1);
	}, []);

	const handleEditSelection = useCallback(() => {
		setStep(0);
	}, []);

	const resultStep = (
		<ResultStep
			appId={appId}
			selectedStationIds={selectedStationIds}
			data={data}
			isLoading={isValuesLoading}
			isError={isValuesError}
			startDate={startDate}
			endDate={endDate}
			stationsById={stationsById}
			chartType={chartType}
			resolution={isRaw ? "5min" : resolution}
			valuesMode={resolution}
			selectedMetrics={
				isRaw ? [appConfig.defaultMetric ?? "sum"] : selectedMetrics
			}
			showExport={showExport}
			showChartTypeSelect={showChartTypeSelect}
			onChartTypeChange={setChartType}
			onEditSelection={isStepped ? handleEditSelection : undefined}
		/>
	);

	const eventsSection =
		showEvents && isDateRangeValid ? (
			<Section title={t("events.section")}>
				<Events appId={appId} startDate={startDate} endDate={endDate} />

				<CalendarLinks
					startDate={startDate}
					endDate={endDate}
					calendarBaseUrl="/msp/traffic-calendar/calendar"
				/>
			</Section>
		) : null;

	if (isStepped) {
		return (
			<SteppedWizardShell
				step={step}
				onStepChange={setStep}
				onSubmit={handleSteppedSubmit}
			>
				{step === 0 ? (
					<>
						<SelectionPanel
							appId={appId}
							stationType={appConfig.stationType}
							stationsById={stationsById}
							isStationsLoading={stationsQuery.isPending}
							isStationsError={stationsQuery.isError}
							onRetryStations={handleRetryStations}
							selectedStationIds={selectedStationIds}
							onSelectedStationIdsChange={setSelectedStationIds}
							startDate={startDate}
							endDate={endDate}
							onStartDateChange={setStartDate}
							onEndDateChange={setEndDate}
							resolution={resolution}
							onResolutionChange={setResolution}
							onPresetChange={handlePresetChange}
							showPresets={showPresets}
							showResolutionSelect={showResolutionSelect}
							showMetricSelect={showMetricSelect}
							availableMetrics={availableMetrics}
							selectedMetrics={selectedMetrics}
							onSelectedMetricsChange={setSelectedMetrics}
							showBulkActions={true}
							resolutions={resolutions}
							resolutionLabels={appConfig.resolutionLabels}
						/>
						<div className="msca:flex msca:justify-end">
							<WizardPrimaryButton>
								{t("wizard.next")}
							</WizardPrimaryButton>
						</div>
					</>
				) : (
					<>
						{resultStep}
						{eventsSection}
					</>
				)}
			</SteppedWizardShell>
		);
	}

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
			}}
		>
			<SelectionPanel
				appId={appId}
				stationType={appConfig.stationType}
				stationsById={stationsById}
				isStationsLoading={stationsQuery.isPending}
				isStationsError={stationsQuery.isError}
				onRetryStations={handleRetryStations}
				selectedStationIds={selectedStationIds}
				onSelectedStationIdsChange={setSelectedStationIds}
				startDate={startDate}
				endDate={endDate}
				onStartDateChange={setStartDate}
				onEndDateChange={setEndDate}
				resolution={resolution}
				onResolutionChange={setResolution}
				onPresetChange={handlePresetChange}
				showPresets={showPresets}
				showResolutionSelect={showResolutionSelect}
				showMetricSelect={showMetricSelect}
				availableMetrics={availableMetrics}
				selectedMetrics={selectedMetrics}
				onSelectedMetricsChange={setSelectedMetrics}
				resolutions={resolutions}
				resolutionLabels={appConfig.resolutionLabels}
			/>

			<div className="msca:my-3 msca:border-t msca:border-(--msca-color-border)" />

			{resultStep}
			{eventsSection}
		</form>
	);
}

export function CountAggregatorWizard({
	appId,
	initialSelectedStationIds = [],
}: {
	appId: string;
	initialSelectedStationIds?: readonly number[];
}): ReactElement {
	const appConfig = useAppConfig(appId);

	return (
		<CountAggregatorWizardContent
			key={`${appId}:${appConfig.stationType}`}
			appId={appId}
			initialSelectedStationIds={initialSelectedStationIds}
		/>
	);
}
