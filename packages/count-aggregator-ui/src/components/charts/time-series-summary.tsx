import {type ReactElement, useMemo, useState} from "react";

import {type SeriesExtreme, summarizeValues} from "../../lib/series-summary.js";
import {getSeriesMetrics} from "../../lib/series-table.js";
import {cn} from "../../lib/utils.js";
import type {TimeSeriesTextProps} from "../../types";
import {WizardButton} from "../wizard/wizard-button.js";
import {useSeriesText} from "./use-series-text.js";

/** More sentences would push the chart off the screen. */
const VISIBLE_SENTENCES = 6;

/** Labels of the selected stations and metrics that have no series: nothing was measured. */
function getEmptyLabels(
	{
		chartSeries = [],
		selectedStationIds,
		selectedMetrics,
		rawValues,
	}: TimeSeriesTextProps,
	labels: ReturnType<typeof useSeriesText>["labels"],
): string[] {
	const metrics =
		selectedMetrics === undefined || rawValues
			? getSeriesMetrics(chartSeries)
			: selectedMetrics;

	return selectedStationIds.flatMap((stationId) => {
		const measured = chartSeries
			.filter((entry) => entry.stationId === stationId)
			.map(({metric}) => metric);

		return measured.length === 0
			? [labels.station(stationId)]
			: metrics
					.filter((metric) => !measured.includes(metric))
					.map((metric) => labels.series({stationId, metric}));
	});
}

/**
 * Sums up each series of a chart in a sentence: total, highest and lowest value with their times.
 * Takes the props of `TimeSeriesChart` and renders nothing without measurements.
 */
export function TimeSeriesSummary(
	props: TimeSeriesTextProps,
): ReactElement | null {
	const {chartSeries, rawValues = false, className} = props;
	const [showAll, setShowAll] = useState(false);
	const {t, labels, formatTime, formatValue, formatCount, period} =
		useSeriesText(props);
	const summaries = useMemo(
		() =>
			chartSeries?.map((entry) => ({
				entry,
				summary: summarizeValues(entry.values),
			})) ?? [],
		[chartSeries],
	);

	if (!summaries.some(({summary}) => summary !== undefined)) {
		return null;
	}

	const describeTime = ({date, count}: SeriesExtreme) =>
		count === 1
			? formatTime(date)
			: t("summary.repeated", {
					count: formatCount(count),
					time: formatTime(date),
				});
	const describeEmpty = (series: string) => t("summary.empty", {series});
	const describeSeries = ({entry, summary}: (typeof summaries)[number]) => {
		const series = labels.series(entry);
		if (summary === undefined) {
			return describeEmpty(series);
		}

		if (summary.count === 1) {
			return t("summary.single", {
				series,
				value: formatValue(summary.max.value),
				time: formatTime(summary.max.date),
			});
		}

		// Only sums of buckets add up to a total. Averages, extremes and readings do not.
		const hasTotal = entry.metric === "sum" && !rawValues;
		return t(hasTotal ? "summary.total" : "summary.range", {
			series,
			total: formatValue(summary.total),
			count: formatCount(summary.count),
			max: formatValue(summary.max.value),
			maxTime: describeTime(summary.max),
			min: formatValue(summary.min.value),
			minTime: describeTime(summary.min),
		});
	};
	const sentences = [
		...summaries.map(describeSeries),
		...getEmptyLabels(props, labels).map(describeEmpty),
	];
	const textClassName = cn("msca:text-sm", className);

	if (sentences.length === 1) {
		return (
			<div className={textClassName}>
				<p>{period}</p>
				<p>{sentences[0]}</p>
			</div>
		);
	}

	return (
		<div className={textClassName}>
			<p className="msca:mb-1">{period}</p>
			<ul className="msca:space-y-1">
				{(showAll
					? sentences
					: sentences.slice(0, VISIBLE_SENTENCES)
				).map((sentence, index) => (
					<li key={index}>{sentence}</li>
				))}
			</ul>
			{sentences.length > VISIBLE_SENTENCES ? (
				<WizardButton
					className="msca:mt-2"
					aria-expanded={showAll}
					onClick={() => setShowAll(!showAll)}
				>
					{t("summary.showAll", {
						count: formatCount(sentences.length),
					})}
				</WizardButton>
			) : null}
		</div>
	);
}
