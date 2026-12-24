---
"@mapsight/count-aggregator-ui": minor
---

Charts can now be read without seeing them. Each chart has a name with its stations, metric and the period it draws. The left and right arrow keys announce date, series and value, once per move. The small charts in feature details do the same; before, they had no name and ran date and value together.

The wizard and the overview charts also show a summary sentence before each chart (total, highest and lowest value with their times) and a "Show as table" button below it. The table has the rows of the CSV export, including both readings of the hour that repeats in autumn. Both use all measurements, even when the chart is cut off at 5,000 points. Charts still draw only the later reading of that hour, but no longer fill a metric it misses with the earlier one.

To keep the previous layout, set `features.chartSummary` and `features.chartTable` to `false`. For standalone charts, render the new `TimeSeriesSummary` and `TimeSeriesTable` with the props of `TimeSeriesChart`.

The dates and numbers of the axis and the tooltip now follow `config.locale` if it is set. Until now they always followed `document.documentElement.lang`. They change for you if the two differ: a page with `lang="de"` and `locale: "en"` now shows English dates and numbers in its charts. This includes the region: with `lang="en-GB"` and `locale: "en"`, dates change from British to American. Leave `locale` out to keep the format of the page.

A standalone `TimeSeriesChart` without `selectedMetrics` no longer adds the metric to each series in the tooltip when all series have the same one.

All new texts are in German and English and can be overridden with `translations`. `mountSmartCityMetrics` now accepts `translations` too.
