---
"@mapsight/core": patch
"@mapsight/ui": patch
"@mapsight/lib-ol": patch
"@mapsight/lib-redux": patch
"@mapsight/vector-style-compiler": patch
"@mapsight/traffic-style": patch
---

Stop depending on the retired `@mapsight/lib-js`. The few helpers each package used now live in that package, with the same behaviour. Hosts that import `@mapsight/lib-js` themselves keep working with its published 3.x releases, but should add it as a direct dependency if they only got it through a Mapsight package.
