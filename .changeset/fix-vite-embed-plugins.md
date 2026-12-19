---
"@mapsight/vite-host-embed": patch
"@mapsight/vite-count-aggregator-embed": patch
---

Fix edge cases in the Vite host embed and count-aggregator embed plugins:

- Emit valid Apache `<FilesMatch>` regexes when `embedTypeEntries` is empty (no leading `|` empty branch) and escape regex metacharacters in entry and stylesheet names.
- Rewrite quoted (`url("/img/...")`, `url('/img/...')`) and whitespace-padded CSS `url()` paths without double-prefixing already-rewritten, `data:`, or `http(s):` URLs.
- Skip copying missing `public/img` (and missing `assets/` during count-aggregator finalization) cleanly instead of crashing with `ENOENT`.
- Derive the dev runtime entry alias from `runtimeEntryFile`, `embedTypeEntries[runtimeEntry]`, or `entries/<runtimeEntry>.ts` in that precedence order (custom `runtimeEntry` names previously fell back to `entries/embed.ts` in dev mode; `runtimeEntry: "embed"` keeps `entries/embed.ts` by default) and preserve query strings on dev path rewrites.
