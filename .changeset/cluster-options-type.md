---
"@mapsight/core": patch
---

Make `showExpansion` optional in the `ClusterOptions` type. Since 14.11.0, TypeScript rejected complete options objects written for older versions. `setClusterFeaturesOptions()` now also accepts only some of the options, as it already did at runtime.
