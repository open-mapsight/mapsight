---
"@mapsight/ui": patch
---

The time filter uses dates that visitors entered before the page was hydrated, or that the browser restored when they came back to it. Before, the fields showed these dates, but the filter ignored them. In 7.x, this happened with `v8_nativeTimeFilter`.
