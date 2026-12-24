import type {
	BucketMetric,
	Resolution,
	StationType,
} from "@mapsight/count-aggregator-api";

import type {
	CountAggregatorLocale,
	CountAggregatorTranslationKey,
} from "../lib/i18n.js";

export type DataResolution = Resolution;

export type ValuesMode = Resolution | "raw";

export type ChartType = "line" | "column" | "area";

export interface Station {
	id: number;
	typeName: string;
	status: string | null;
	label: string | null;
	originId: string;
	sectionDescription?: string;
}

export interface StationValue {
	date: Date;
	value: number;
	/**
	 * Position in the API response. The mappers set it if a time occurs more than once, as in the
	 * hour that repeats when clocks go back. Values of several metrics with the same position belong
	 * together.
	 */
	row?: number;
}

export interface ChartSeries {
	key: string;
	stationId: number;
	metric: BucketMetric;
	values: StationValue[];
	/** All values, if `values` was cut off at the data limit of the chart. */
	completeValues?: StationValue[];
}

export interface StationData {
	stationId: number;
	values: StationValue[];
	valuesByMetric: Partial<Record<BucketMetric, StationValue[]>>;
}

export interface AggregatedValuesData {
	stationsById: Map<number, StationData>;
}

export interface ValuesRequest {
	stationIds: readonly number[];
	startDate: Date;
	endDate: Date;
	resolution?: Resolution;
	metrics?: readonly BucketMetric[];
}

export interface TrafficEvent {
	id: number;
	title: string;
	start_date: string;
	end_date: string;
	full_day: boolean;
	start_time: string | null;
	end_time: string | null;
}

export interface TrafficEventsData {
	manualEvents: TrafficEvent[];
}

export interface StationRef {
	id: number;
	isEnabled: boolean;
}

export interface DayDateRange {
	type: "day";
	date: Date;
}

export interface SpanDateRange {
	type: "range";
	startDate: Date;
	endDate: Date;
	dayClassFilter?: number[];
	weekdayFilter?: Record<string, boolean>;
}

export type DateRange = DayDateRange | SpanDateRange;

export interface PresetData {
	id: number;
	value: number;
	name: string;
	mainStationId: number;
	additionalStationRefs: StationRef[];
	additionalDateRanges: DateRange[];
}

/** Platform-only endpoints not yet in the count-aggregator OpenAPI contract. */
export interface CountAggregatorPlatformEndpoints {
	events?: string;
	presets?: string;
}

export interface CountAggregatorLinkBuilders {
	calendarUrl: (dateYmd: string) => string;
	eventUrl: (endDateYmd: string, eventId: number) => string;
}

export type UiVariant = "single-page" | "stepped";

export interface CountAggregatorFeatures {
	resolutionSelect?: boolean;
	rawValues?: boolean;
	chartTypeSelect?: boolean;
	metricSelect?: boolean;
	export?: boolean;
	presets?: boolean;
	events?: boolean;
	/** Sentences with total, highest and lowest value before each chart. On unless `false`. */
	chartSummary?: boolean;
	/** "Show as table" button below each chart. On unless `false`. */
	chartTable?: boolean;
}

export interface CountAggregatorAppConfig {
	id: string;
	apiBaseUrl: string;
	stationType: StationType;
	uiVariant?: UiVariant;
	defaultMetric?: BucketMetric;
	availableMetrics?: readonly BucketMetric[];
	defaultChartMetrics?: readonly BucketMetric[];
	primaryMetricLabel?: string;
	valueUnit?: string | null;
	displayPrecision?: number;
	defaultResolution?: Resolution;
	defaultChartType?: ChartType;
	/** Compact comparison labels; full station labels remain the default. */
	comparisonTooltip?: "full" | "compact";
	resolutions?: readonly Resolution[];
	resolutionLabels?: Partial<Record<ValuesMode, string>>;
	features?: CountAggregatorFeatures;
	endpoints?: CountAggregatorPlatformEndpoints;
}

export interface CountAggregatorConfig {
	apps: Record<string, CountAggregatorAppConfig>;
	links: CountAggregatorLinkBuilders;
	locale?: CountAggregatorLocale;
	translations?: Partial<Record<CountAggregatorTranslationKey, string>>;
	/** Heading used for wizard and chart sections; choose it for the host outline. */
	sectionHeadingAs?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
}

export interface TimeSeriesChartProps {
	type: ChartType;
	appId: string;
	selectedStationIds: readonly number[];
	selectedMetrics?: readonly BucketMetric[];
	chartSeries: ChartSeries[] | undefined;
	resolution: DataResolution;
	startDate: Date;
	endDate: Date;
	stationsById: Map<number, Station> | undefined;
	/**
	 * Insert empty buckets at the `resolution` step so line and area charts break at missing data.
	 * Disable for irregular measurements such as raw values. Defaults to `true`.
	 */
	breakAtGaps?: boolean;
	/**
	 * Which fields of the dates in `chartSeries`, `startDate` and `endDate` hold the time to show.
	 * `"utc"` is right for data from this package's hooks and mappers: the API sends the
	 * local time of the station, and its dates carry that in UTC fields. Use `"local"` (default) for dates
	 * in the browser's time zone.
	 */
	dateFields?: "utc" | "local";
	/**
	 * The values are single readings instead of buckets. Texts then name them "Raw values" instead of
	 * the metric and do not add them up.
	 */
	rawValues?: boolean;
	className?: string;
	emptyMessage?: string;
}

/**
 * Props of `TimeSeriesSummary` and `TimeSeriesTable`: those of the chart they belong to. The dates
 * are the selected period, if there is one. The texts name the period that the values cover.
 */
export type TimeSeriesTextProps = Pick<
	TimeSeriesChartProps,
	| "appId"
	| "selectedStationIds"
	| "selectedMetrics"
	| "chartSeries"
	| "resolution"
	| "stationsById"
	| "dateFields"
	| "rawValues"
	| "className"
> &
	Partial<Pick<TimeSeriesChartProps, "startDate" | "endDate">>;

export type {BucketMetric, Resolution, StationType};
