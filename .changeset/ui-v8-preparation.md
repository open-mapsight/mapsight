---
"@mapsight/ui": major
"@mapsight/count-aggregator-ui": patch
---

Make ARIA control tooltips, expanding list search, plain-text layer attributions, key-deleting `unset`, contextual headings, themed icon masks, and skip links the defaults. Remove the v8 future switches and compatibility APIs for legacy embed bags, global events, raw HTML list rows, import aliases, reducer types, global tag-filter caching, and the presentational list toggle export.

Stack filters above the list on mobile. Use native date inputs in the UI time filter and include the whole final UTC day when submitting a range. Read tag entry counts independently from group counts and use host colour tokens for surfaces. Remove the corresponding v8 keys from `future` and Sass configuration.

Migrate the count-aggregator AppChannel import to the supported entry point. See the [v8 migration inventory](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/UI_V8_MIGRATION.md) for replacements and remaining scope decisions. This major release is being prepared in a draft PR; the cut date is undecided.

Follow the [v7 to v8 upgrade guide](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/UPGRADE_TO_UI_V8.md) for staged host migration, before/after examples, and deployment checks.
