---
"@mapsight/vite-host-embed": patch
---

Keep minified stylesheets minified when `rewriteCssUrlPaths` rewrites their `/img/` URLs. Vite's trailing comment line made production CSS come out expanded.
