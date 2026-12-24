---
"@mapsight/count-aggregator-ui": minor
---

Charts can now be read without seeing them. Each chart has a name with its stations, metric and period. The left and right arrow keys announce date, series and value, once per move. The small charts in feature details do the same; before, they had no name and ran date and value together.

The wizard and the overview charts also show a summary sentence before each chart (total, highest and lowest value with their times) and a "Show as table" button below it. The table has the rows of the CSV export. Both use all measurements, even when the chart is cut off at 5,000 points.

To keep the previous layout, set `features.chartSummary` and `features.chartTable` to `false`. For standalone charts, render the new `TimeSeriesSummary` and `TimeSeriesTable` with the props of `TimeSeriesChart`.

All new texts are in German and English and can be overridden with `translations`. `mountSmartCityMetrics` now accepts `translations` too.
