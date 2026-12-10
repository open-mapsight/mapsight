---
"@mapsight/ui": major
"@mapsight/count-aggregator-ui": patch
---

Prepare UI v8: make ARIA control tooltips, expanding list search, plain-text layer attributions, key-deleting `unset`, contextual headings, themed icon masks, and skip links the defaults. Remove the v8 future switches and compatibility APIs for legacy embed bags, global events, raw HTML list rows, import aliases, reducer types, global tag-filter caching, and the presentational list toggle export.

Migrate the count-aggregator AppChannel import to the supported entry point. See the [v8 migration inventory](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/UI_V8_MIGRATION.md) for replacements and remaining scope decisions. This major release is being prepared in a draft PR; the cut date is undecided.

Follow the [v7 to v8 upgrade guide](https://github.com/open-mapsight/mapsight/blob/main/docs/integration/UPGRADE_TO_UI_V8.md) for staged host migration, before/after examples, and deployment checks.
