---
"@mapsight/core": minor
"@mapsight/ui-headless": minor
"@mapsight/demos": patch
---

Development builds now explain common config mistakes that used to end in an empty map without a message: misspelled keys and option names, layers and lists that refer to a feature source that does not exist, remote sources without a URL, values of the wrong type, unknown OpenLayers types, missing plugins, and a map center in degrees. Messages suggest the right name. What a config does has not changed, and production builds only log what they logged before.

`validateMapsightConfig()` accepts `isPartial: true` for configs that update an existing state. `@mapsight/core/schema` exports `getConfigProblems()` and `formatConfigProblems()`.
