import {
	airQualityIndexBandLabel,
	isAirQualityIndexUnit,
} from "@mapsight/count-aggregator-api";

import {
	type CountAggregatorLocale,
	resolveCountAggregatorLocale,
} from "./i18n.js";
import {getDocumentLocale} from "./utils.js";

export interface MetricValueFormat {
	displayPrecision: number;
	unit?: string | null;
}

function toBandLocale(locale: string): CountAggregatorLocale {
	return resolveCountAggregatorLocale(locale);
}

/** Like `formatMetricValue`, for many values: creating a number format is slow. */
export function createMetricValueFormatter(
	format: MetricValueFormat,
	locale = getDocumentLocale(),
): (value: number) => string {
	const numberFormat = new Intl.NumberFormat(locale, {
		minimumFractionDigits: format.displayPrecision,
		maximumFractionDigits: format.displayPrecision,
	});

	return (value) => {
		if (isAirQualityIndexUnit(format.unit)) {
			const bandLabel = airQualityIndexBandLabel(
				value,
				toBandLocale(locale),
			);
			if (bandLabel !== undefined) {
				return bandLabel;
			}
		}

		const formatted = numberFormat.format(value);

		return format.unit ? `${formatted} ${format.unit}` : formatted;
	};
}

export function formatMetricValue(
	value: number,
	format: MetricValueFormat,
	locale = getDocumentLocale(),
): string {
	return createMetricValueFormatter(format, locale)(value);
}

export function formatMetricAxisValue(
	value: number,
	format: MetricValueFormat,
	locale = getDocumentLocale(),
): string {
	if (isAirQualityIndexUnit(format.unit)) {
		const bandLabel = airQualityIndexBandLabel(value, toBandLocale(locale));
		if (bandLabel !== undefined) {
			return bandLabel;
		}
	}

	return new Intl.NumberFormat(locale, {
		maximumFractionDigits: format.displayPrecision,
	}).format(value);
}

export function metricValueFormatFromAppConfig(config: {
	displayPrecision?: number;
	valueUnit?: string | null;
}): MetricValueFormat {
	return {
		displayPrecision: config.displayPrecision ?? 0,
		unit: config.valueUnit ?? null,
	};
}
