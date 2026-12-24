---
"@mapsight/count-aggregator-ui": minor
---

Charts now show the local time of the station, as the API sends it. Before, visitors in Germany saw times one hour late in winter and two hours late in summer, and visitors west of Greenwich saw days, months and years shifted back by one. Axis labels now follow the page language instead of the browser language.

Standalone `TimeSeriesChart` still uses browser-local dates by default. Set `dateFields="utc"` for dates from the package's hooks and mappers.

A missing minimum, maximum or average is no longer replaced by the station's default metric.
