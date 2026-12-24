---
"@mapsight/core": patch
"@mapsight/react-native": patch
---

Fix React Native apps that did not start because Hermes rejects `import.meta`, which the development check of `@mapsight/core` contained.
