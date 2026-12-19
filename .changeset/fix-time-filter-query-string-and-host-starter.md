---
"@mapsight/ui-headless": patch
"@mapsight/ui": patch
"mapsight-host-starter": patch
---

Fix `timeFilter` empty-range handling, query-string encoding, `TimeFilter` UI bugs, and `mapsight-host-starter` preset/mount issues:

- `@mapsight/ui-headless`: prevent `timeFilter` from throwing `unreachable()` when `allowEmpty: true` and neither `fromDate` nor `toDate` is set (falling back to the current timestamp lower bound) and compare ISO 8601 timestamps numerically via `Date.parse()`; encode values with `encodeURIComponent()` and preserve `#hash` fragments in `query-string` helpers; add the `"to"` translation entry (`"bis"` / `"to"`).
- `@mapsight/ui`: fix `TimeFilter` Redux selectors to read `options.fromDate`/`options.toDate` (with legacy flat fallback), sync mounted `flatpickr` selections and `minDate`/`maxDate` constraints on mount and external Redux updates, destroy `flatpickr` instances on unmount, parse/format dates consistently in UTC with zero-padded days, generate unique input IDs with `useId()`, and provide an accessible label for the end-date input.
- `mapsight-host-starter`: bind the demo interactive features layer to the `"demo"` feature source so map markers render, and mount immediately when `document.readyState !== "loading"` in the module snippet.
