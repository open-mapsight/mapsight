import type {Resolution, StationType} from "@mapsight/count-aggregator-api";

import type {CountAggregatorTranslationKey} from "../lib/i18n.js";

export type MetricWidgetKind = "timeSeries" | "sumTotal" | "sumLastDay";

export type MetricChartType = "area" | "line";

export type MetricWidgetVariant =
	"default" | "airQualityIndex" | "windDirection";

export interface MetricWidgetConfig {
	kind: MetricWidgetKind;
	resolution?: Resolution;
	limit?: number;
	chartType?: MetricChartType;
	decimals?: number;
	valueScale?: number;
	unit?: string;
	variant?: MetricWidgetVariant;
}

export interface MetricPlaceholderData {
	stationType: StationType;
	stationId: string;
	label: string;
	mapsightIconId?: string;
}

export interface SmartCityMetricsOptions {
	apiBaseUrl?: string;
	showMetricIcons?: boolean;
	getDataViewHref?: (metric: MetricPlaceholderData) => string | undefined;
	dataViewLabel?: string;
	getDownloadWizardHref?: (
		metric: MetricPlaceholderData,
	) => string | undefined;
	downloadWizardLabel?: string;
	/** Overrides for single texts, like `CountAggregatorConfig.translations`. */
	translations?: Partial<Record<CountAggregatorTranslationKey, string>>;
}

export interface MetricSeriesPoint {
	date: Date;
	value: number;
}
