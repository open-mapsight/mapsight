---
"@mapsight/vite-host-embed": patch
---

Replace the custom CSS tokenizer in `rewriteCssUrlPaths` with `lightningcss`'s `Url` visitor (already installed alongside Vite 8).
