---
"@mapsight/traffic-style": patch
"@mapsight/lib-ol": patch
"@mapsight/vector-style-compiler": patch
---

Fix style runtime and compiler bugs:

- `@mapsight/traffic-style`: stop triggering infinite map re-renders when runtime icons resolve to `null`/`undefined`, deduplicate concurrent in-flight lookups per `(cache, cacheKey)`, catch rejected `cache.get()` calls cleanly, and clean up pending feature registrations on failure.
- `@mapsight/lib-ol`: preserve valid falsy feature properties (`0`, `false`, `""`, `null`) in `createPropsFilter`, include `"regularShape"` in `IMAGE_TYPES` to avoid constructing duplicate `RegularShape` instances, and coerce numeric/array CSS style values cleanly while guarding `NaN`.
- `@mapsight/vector-style-compiler`: preserve `.group` selectors following pseudo-states in `mapSelector`, insert special `$` sequences literally in `Replacer`, and fix `regularShape-*` casing in the README example.
