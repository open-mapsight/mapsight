---
"@mapsight/demos": patch
"mapsight-host-starter": patch
"mapsight-vite-spa-starter": patch
---

Fix the Vite vendor chunk regex (`/node_modules\/(react|redux|reselect)/`) so React, Redux, and Reselect are grouped into the dedicated `react-redux` chunk as intended. Also tighten Turborepo build input exclusions across emitting packages to omit test/fixture files and include `packages/ui-headless/*` in starter CI path classification.
