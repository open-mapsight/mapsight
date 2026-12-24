---
"@mapsight/count-aggregator-ui": minor
---

Charts now show the local time of the station, as the API sends it. Before, visitors in Germany saw times one hour late in winter and two hours late in summer, and visitors west of Greenwich saw days, months and years shifted back by one. Axis labels now follow the page language instead of the browser language.

`TimeSeriesChart` expects dates as this package's hooks return them. If you pass your own data with dates in the browser's time zone, set the new prop `dateFields="local"`.

A missing minimum, maximum or average is no longer replaced by the station's default metric.
