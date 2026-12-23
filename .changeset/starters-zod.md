---
"mapsight-host-starter": patch
"mapsight-next-starter": patch
"mapsight-vite-spa-starter": patch
---

Remove the `zod` alias and dependency. The alias pointed bundlers at the CommonJS build of `zod`, which cannot be tree-shaken. Without it, visitors download 67 to 88 KB less JavaScript (gzipped). If you copied a starter earlier, remove `zodAlias` from your bundler config, too.
