---
"@mapsight/ui": minor
"@mapsight/ui-headless": minor
---

Set `createOptions.future.v8_nativeTimeFilter` to `true` for native date fields in the browser's locale. Submitting a range includes its entire last UTC day. The 7.x default keeps Flatpickr and submits midnight for both bounds.

In development, the time filter warns about date-times without a time zone.
