---
"@mapsight/core": patch
"@mapsight/lib-redux": patch
---

Store OpenLayers layer tags in a module-private `WeakMap` instead of mutating `__nnms3__*` properties on layer instances, replace remaining `@ts-ignore`/`@ts-expect-error` suppressions in core map interactions and vector source helpers with explicit types, and tighten `@mapsight/lib-redux` typing (`observeStateOnce`, `local-storage`, `combineSubPathReducers`, `cloneAction`, `enableAsyncDispatch`) for strict ESLint compliance.
